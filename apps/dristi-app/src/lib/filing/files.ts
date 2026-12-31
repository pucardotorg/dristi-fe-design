"use client";

/**
 * Reading uploaded files back for display: object URLs for images, page-1 renders for
 * PDFs, and a hook that gives a screen a displayable image for any stored file.
 *
 * A document saved on the backend case is read from the case
 * (`CaseFilingRepository.getDocumentFile`, the document stream), so every browser shows
 * what the case holds. A file not on the case yet (still uploading, or its upload failed)
 * is read from this browser, and so is a saved one the case can't be reached for. Cached
 * for the life of the tab.
 */

import * as React from "react";

import { isApiError } from "@/lib/api";

import { fileRefFor, getCaseFilingRepository, getRepository } from "./data";
import { caseFileSource, type CaseFileSource } from "./intake-read";
import { useOptionalFiling } from "./store";
import type { StoredFileRef } from "./types";

export type { CaseFileSource };

function caseKey(source: CaseFileSource): string {
  return `case:${source.caseId}:${source.caseDocumentId}`;
}

const caseBlobCache = new Map<string, Promise<Blob | null>>();

/**
 * A saved document's file from the case; `null` when the case no longer has it (404).
 * Any other failure rejects, so a network or server error is never mistaken for a missing
 * document, and is not cached: the next read tries again.
 */
export function getCaseDocumentBlob(source: CaseFileSource): Promise<Blob | null> {
  const key = caseKey(source);
  let p = caseBlobCache.get(key);
  if (!p) {
    p = getCaseFilingRepository()
      .getDocumentFile(source.caseId, source.caseDocumentId)
      .catch((error: unknown) => {
        caseBlobCache.delete(key);
        if (isApiError(error) && error.status === 404) return null;
        throw error;
      });
    caseBlobCache.set(key, p);
  }
  return p;
}

/**
 * Keep the bytes just uploaded as the case's copy of the document, so showing it does not
 * download what this browser sent a moment ago.
 */
export function rememberCaseDocument(source: CaseFileSource, blob: Blob) {
  caseBlobCache.set(caseKey(source), Promise.resolve(blob));
}

/** The read order for a file: case first, then this browser's copy. */
/** A file inside a draft: from the case when it is saved there, else this browser's store. */
function readFile(id: string, source: CaseFileSource | null): Promise<Blob | null> {
  return readCaseThenHere(source ? () => getCaseDocumentBlob(source) : null, () => getFileBlob(id));
}

export async function readCaseThenHere(
  fromCase: (() => Promise<Blob | null>) | null,
  fromHere: () => Promise<Blob | null>,
): Promise<Blob | null> {
  if (!fromCase) return fromHere();
  try {
    const blob = await fromCase();
    if (blob) return blob;
  } catch (error) {
    const here = await fromHere();
    if (here) return here;
    throw error;
  }
  return fromHere();
}

export function isPdfRef(ref: StoredFileRef | null | undefined): boolean {
  return !!ref && (ref.type === "application/pdf" || ref.ext === "PDF");
}

/** "2.1 MB" / "640 KB" from bytes. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "1:07" from seconds. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * A video file's own duration, read from its metadata via a throwaway `<video>` element.
 * `null` when the browser cannot determine it (unsupported codec, corrupt file) — the
 * caller falls back to a file-size cap in that case, since duration cannot be enforced.
 */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = "metadata";
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}

const blobCache = new Map<string, Promise<Blob | null>>();

/**
 * Case documents picked in this tab, held in memory while they upload and until the tab
 * closes: never written to this browser's storage. Once on the case, a document is read
 * from there (`getCaseDocumentBlob`).
 */
const heldFiles = new Map<string, Blob>();

/** Hold a picked case document in memory and return the reference the draft keeps. */
export function holdUpload(file: File): StoredFileRef {
  const ref = fileRefFor(file);
  heldFiles.set(ref.id, file);
  return ref;
}

export function getFileBlob(id: string): Promise<Blob | null> {
  const held = heldFiles.get(id);
  if (held) return Promise.resolve(held);
  let p = blobCache.get(id);
  if (!p) {
    p = getRepository()
      .getFile(id)
      .then((f) => f?.blob ?? null)
      .catch(() => null);
    blobCache.set(id, p);
  }
  return p;
}

export function forgetFile(id: string) {
  heldFiles.delete(id);
  blobCache.delete(id);
  const url = urlCache.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    urlCache.delete(id);
  }
  pageCache.delete(id);
}

/** Drop a stored file for good: its cached previews here and its bytes in the file store. */
export function discardStoredFile(id: string) {
  forgetFile(id);
  void getRepository().deleteFile(id);
}

const urlCache = new Map<string, string>();

/** Object URL for a blob, made once per key. */
function urlFor(key: string, blob: Blob): string {
  const hit = urlCache.get(key);
  if (hit) return hit;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}

/** Object URL for the raw bytes (images render directly; PDFs open in an iframe). */
export async function getFileUrl(id: string): Promise<string | null> {
  const hit = urlCache.get(id);
  if (hit) return hit;
  const blob = await getFileBlob(id);
  return blob ? urlFor(id, blob) : null;
}

/* ───────────────────────────── PDF rendering ───────────────────────────── */

export type RenderedPage = {
  /** PNG data URL of page 1. */
  dataUrl: string;
  width: number;
  height: number;
  /** Text layer of page 1, when the PDF has one (empty for scans). */
  text: string;
  /** Text items with positions, in page pixel space at the render scale. */
  items: { str: string; x: number; y: number; w: number; h: number }[];
  /** How many pages the whole PDF has. */
  pageCount?: number;
};

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function pdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((m) => {
      m.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.min.mjs";
      return m;
    });
  }
  return pdfjsPromise;
}

const pageCache = new Map<string, Promise<RenderedPage | null>>();

/**
 * Render a PDF page (page 1 by default) to a PNG (long edge ≈ `maxEdge`px) and pull its text
 * layer. Cached per file id when one is given; a page other than 1 gets its own cache key, so
 * page 1 stays keyed by the bare `cacheId` (what `discardStoredFile` clears).
 */
export function renderPdfFirstPage(
  blob: Blob,
  opts: { maxEdge?: number; cacheId?: string; page?: number } = {},
): Promise<RenderedPage | null> {
  const { maxEdge = 1600, cacheId, page: pageNumber = 1 } = opts;
  const key = cacheId ? (pageNumber === 1 ? cacheId : `${cacheId}#${pageNumber}`) : undefined;
  if (key) {
    const hit = pageCache.get(key);
    if (hit) return hit;
  }
  const p = (async () => {
    try {
      const lib = await pdfjs();
      const data = new Uint8Array(await blob.arrayBuffer());
      const task = lib.getDocument({ data });
      const doc = await task.promise;
      const page = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(4, maxEdge / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const content = await page.getTextContent();
      const items: RenderedPage["items"] = [];
      const lines: string[] = [];
      for (const it of content.items) {
        if (!("str" in it)) continue;
        const [a, , , d, e, f] = it.transform as number[];
        const h = Math.abs(d || a) * scale;
        const x = e * scale;
        const y = viewport.height - f * scale - h;
        items.push({ str: it.str, x, y, w: (it.width ?? 0) * scale, h });
        lines.push(it.str + (it.hasEOL ? "\n" : " "));
      }
      const text = lines
        .join("")
        .replace(/[ \t]+\n/g, "\n")
        .trim();
      const out: RenderedPage = {
        dataUrl: canvas.toDataURL("image/png"),
        width: canvas.width,
        height: canvas.height,
        text,
        items,
        pageCount: doc.numPages,
      };
      await task.destroy();
      return out;
    } catch {
      return null;
    }
  })();
  if (key) pageCache.set(key, p);
  return p;
}

/* ─────────────────────── Documents the case holds, not this browser ─────────────────────── */

const CASE_DOCUMENT_REF_PREFIX = "case-document:";

/**
 * The id a draft gives the file of a document that lives on the backend case and not in this
 * browser (a draft hydrated for a correction). It stands in for a stored upload's id, so a
 * slot can show the document's name and size and a flag can name "the file scrutiny saw";
 * `useFilePreview` streams it from the case instead of reading the local store.
 */
export function caseDocumentRefId(caseDocumentId: string): string {
  return `${CASE_DOCUMENT_REF_PREFIX}${caseDocumentId}`;
}

/** Whether a file id names a document held on the case rather than a local upload. */
export function isCaseDocumentRefId(fileId: string): boolean {
  return fileId.startsWith(CASE_DOCUMENT_REF_PREFIX);
}

/** Extract the case-document id from a case-document ref id, or `null` if it is not one. */
export function parseCaseDocumentRefId(fileId: string): string | null {
  if (!isCaseDocumentRefId(fileId)) return null;
  return fileId.slice(CASE_DOCUMENT_REF_PREFIX.length);
}

/* ───────────────────────────── Preview hook ────────────────────────────── */

export type FilePreview =
  | { status: "loading" }
  | { status: "missing" }
  /** The case couldn't be read and this browser has no copy: worth trying again. */
  | { status: "failed"; retry: () => void }
  | {
      status: "ready";
      kind: "image" | "pdf" | "other";
      imageUrl: string | null;
      fileUrl: string | null;
    };

/** Every page of a PDF as an image, up to `maxPages`, cached per file. */
const pagesCache = new Map<string, Promise<string[]>>();

export function renderPdfPageImages(
  blob: Blob,
  opts: { maxEdge?: number; cacheId?: string; maxPages?: number } = {},
): Promise<string[]> {
  const { maxEdge = 1600, cacheId, maxPages = 30 } = opts;
  if (cacheId) {
    const hit = pagesCache.get(cacheId);
    if (hit) return hit;
  }
  const p = (async () => {
    try {
      const lib = await pdfjs();
      const task = lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
      const doc = await task.promise;
      const urls: string[] = [];
      for (let n = 1; n <= Math.min(doc.numPages, maxPages); n += 1) {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: Math.min(4, maxEdge / Math.max(base.width, base.height)),
        });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) break;
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        urls.push(canvas.toDataURL("image/png"));
      }
      await task.destroy();
      return urls;
    } catch {
      return [];
    }
  })();
  if (cacheId) pagesCache.set(cacheId, p);
  return p;
}

/**
 * A stored file's pages as images: one for an image, every page for a PDF, none otherwise.
 * Read like `useFilePreview`: inside a draft, a file saved on the case comes from the case,
 * and a read that fails offers `retry` rather than reading as a missing file.
 */
export type FilePages =
  | { status: "loading" | "missing" }
  | { status: "failed"; retry: () => void }
  | { status: "ready"; pages: string[]; fileUrl: string | null };

export function useFilePages(ref: StoredFileRef | null | undefined): FilePages {
  const id = ref?.id ?? null;
  const type = ref?.type ?? "";
  const ext = ref?.ext ?? "";
  const draft = useOptionalFiling()?.draft ?? null;
  const source = draft && id ? caseFileSource(draft, id) : null;
  const sourceCaseId = source?.caseId ?? null;
  const sourceDocumentId = source?.caseDocumentId ?? null;
  const [result, setResult] = React.useState<{
    id: string;
    attempt: number;
    pages: FilePages;
  } | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const retry = React.useCallback(() => setAttempt((n) => n + 1), []);

  React.useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const onCase =
      sourceCaseId && sourceDocumentId
        ? { caseId: sourceCaseId, caseDocumentId: sourceDocumentId }
        : null;
    const key = onCase ? caseKey(onCase) : id;
    const show = (pages: FilePages) => setResult({ id, attempt, pages });
    (async () => {
      let blob: Blob | null;
      try {
        blob = await readFile(id, onCase);
      } catch {
        if (!cancelled) show({ status: "failed", retry });
        return;
      }
      if (cancelled) return;
      if (!blob) {
        show({ status: "missing" });
        return;
      }
      const fileUrl = urlFor(key, blob);
      const pages = type.startsWith("image/")
        ? [fileUrl]
        : type === "application/pdf" || ext === "PDF"
          ? await renderPdfPageImages(blob, { cacheId: key })
          : [];
      if (cancelled) return;
      show({ status: "ready", pages, fileUrl });
    })();
    return () => {
      cancelled = true;
    };
  }, [id, type, ext, sourceCaseId, sourceDocumentId, attempt, retry]);

  if (!id) return { status: "missing" };
  return result && result.id === id && result.attempt === attempt
    ? result.pages
    : { status: "loading" };
}

/**
 * A displayable picture of a stored file: the image itself, page 1 of a PDF, or nothing
 * (unsupported type). `fileUrl` is the raw object URL for "open original".
 *
 * The file comes from this browser's own upload (`ref`), or — when the draft was hydrated
 * from the backend and holds no local blob — from the case via `source`
 * (`caseId`/`caseDocumentId`), streamed through the repository. `ref` still carries the
 * name/type hints when both are present.
 */
export function useFilePreview(
  ref: StoredFileRef | null | undefined,
  source?: { caseId: string; caseDocumentId: string } | null,
): FilePreview {
  // A document held on the case has no local blob, whatever stands in for it on the draft.
  const id = ref && !isCaseDocumentRefId(ref.id) ? ref.id : null;
  const type = ref?.type ?? "";
  const ext = ref?.ext ?? "";
  // No source given (the Documents step's slot rows): inside a draft, a file saved on the
  // case is found from the draft, as `useFilePages` does, so a reopened draft still shows it.
  const draft = useOptionalFiling()?.draft ?? null;
  const found = source ?? (draft && ref ? caseFileSource(draft, ref.id) : null);
  const caseId = found?.caseId ?? null;
  const docId = found?.caseDocumentId ?? null;
  // A local upload is keyed by its file id; a backend document by its case-document id.
  const key = id ?? (docId ? `doc:${docId}` : null);
  // Keyed so a new file reads as "loading" without resetting state in the effect.
  const [result, setResult] = React.useState<{ key: string; preview: FilePreview } | null>(null);

  React.useEffect(() => {
    if (!key) return;
    let cancelled = false;
    let created: string | null = null;
    (async () => {
      let blob: Blob | null = null;
      let fileUrl: string | null = null;
      if (id) {
        blob = await getFileBlob(id);
        if (blob) fileUrl = await getFileUrl(id);
      } else if (caseId && docId) {
        try {
          blob = await getCaseFilingRepository().openDocument(caseId, docId);
        } catch {
          blob = null;
        }
        if (blob) {
          created = URL.createObjectURL(blob);
          fileUrl = created;
        }
      }
      if (cancelled) {
        if (created) URL.revokeObjectURL(created);
        return;
      }
      if (!blob) {
        setResult({ key, preview: { status: "missing" } });
        return;
      }
      const mime = type || blob.type || "";
      if (mime.startsWith("image/")) {
        setResult({ key, preview: { status: "ready", kind: "image", imageUrl: fileUrl, fileUrl } });
        return;
      }
      if (mime === "application/pdf" || ext === "PDF") {
        const page = await renderPdfFirstPage(blob, { cacheId: key });
        if (cancelled) return;
        setResult({
          key,
          preview: { status: "ready", kind: "pdf", imageUrl: page?.dataUrl ?? null, fileUrl },
        });
        return;
      }
      setResult({ key, preview: { status: "ready", kind: "other", imageUrl: null, fileUrl } });
    })();
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [key, id, type, ext, caseId, docId]);

  if (!key) return { status: "missing" };
  return result && result.key === key ? result.preview : { status: "loading" };
}
