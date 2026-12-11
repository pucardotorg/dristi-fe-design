/**
 * Repository access for the filing screens. Two contracts, each chosen in one place, lazily
 * (server code imports this module for its helpers, such as `newId`):
 *
 *   - `getRepository()`: drafts and file bytes (`FilingRepository`). They stay in this
 *     browser (`indexeddb.ts`) in every build for now, whatever `NEXT_PUBLIC_DATA_SOURCE`
 *     says: see below.
 *   - `getCaseFilingRepository()`: the backend case each step saves to
 *     (`CaseFilingRepository`): the sandbox (`indexeddb.ts`) or the backend (`http.ts`), by
 *     `caseFilingSource`.
 */

import {
  AUTH_SOURCE,
  DATA_SOURCE,
  browserOnly,
  selectRepository,
  type DataSource,
  type OnlyContract,
} from "@/lib/data/source";

import { createCaseFilingApi } from "./http";
import { IndexedDbCaseFilingRepository, IndexedDbFilingRepository } from "./indexeddb";
import type { CaseFilingRepository, FilingRepository, StoredFile } from "./repository";
import type { FilingDraft, StoredFileRef } from "../types";

export type { CaseFilingRepository, FilingRepository, StoredFile } from "./repository";

/**
 * Drafts stay in this browser in every build, as they did before the data switch. The
 * backend has no draft endpoints yet, and the browser copy is the real working copy that
 * each filing step saves to the backend case from, so an `api` build needs it too. Only
 * the demo content in it (sample drafts, demo scrutiny returns) is sandbox-only.
 *
 * When drafts get a backend (#52), this follows `NEXT_PUBLIC_DATA_SOURCE` again through
 * `repositoryFor`, with `HttpFilingRepository` (`http.ts`) for `api` builds.
 */
const browserDrafts = browserOnly("filing", () => new IndexedDbFilingRepository());
let drafts: FilingRepository | null = null;
let active: FilingRepository | null = null;

export function getRepository(): FilingRepository {
  return active ?? (drafts ??= browserDrafts());
}

/**
 * Where the backend case lives. Its calls need a real session, so it is the sandbox only
 * when sign-in is in the sandbox too (`npm run dev:sandbox`, previews). Every other build
 * keeps drafts in the browser and saves cases to the backend.
 */
export function caseFilingSource(data: DataSource, auth: DataSource): DataSource {
  return data === "sandbox" && auth === "sandbox" ? "sandbox" : "api";
}

let caseFiling: CaseFilingRepository | null = null;

export function getCaseFilingRepository(): CaseFilingRepository {
  caseFiling ??= selectRepository<CaseFilingRepository>(
    caseFilingSource(DATA_SOURCE, AUTH_SOURCE),
    "caseFiling",
    {
      sandbox: browserOnly("caseFiling", () => new IndexedDbCaseFilingRepository()),
      http: () =>
        createCaseFilingApi() satisfies OnlyContract<
          ReturnType<typeof createCaseFilingApi>,
          CaseFilingRepository
        >,
    },
  );
  return caseFiling;
}

/**
 * Put another repository in front of the browser's own while one draft is open from
 * somewhere else: a bulk case lives on the server (`lib/bulk/case-repository.ts`), so its
 * uploads and file reads have to go there too. `FilingProvider` sets it for the draft it
 * holds and clears it on leaving; `null` restores the default.
 */
export function setActiveRepository(repo: FilingRepository | null): void {
  active = repo;
}

/** Short, URL-safe id for drafts, files and rows. */
export function newId(prefix = ""): string {
  const raw =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${raw.slice(0, 12)}` : raw.slice(0, 12);
}

const REF_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/** Stand-in payment reference — the shape a gateway returns, generated locally. */
export function newPaymentRef(): string {
  const n = 10;
  let out = "";
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = new Uint8Array(n);
    crypto.getRandomValues(bytes);
    for (const b of bytes) out += REF_ALPHABET[b % REF_ALPHABET.length];
  } else {
    for (let i = 0; i < n; i += 1) {
      out += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)];
    }
  }
  return `TXN-${out}`;
}

/** Stand-in case number — the sandbox generates one rather than getting it from a court. */
export function newCaseFileNumber(): string {
  const serial = String(Date.now() % 1_000_000).padStart(6, "0");
  return `KL-${serial}-${new Date().getFullYear()}`;
}

/** The reference a draft keeps for a picked file, under a new id. */
export function fileRefFor(file: File): StoredFileRef {
  const ext = (file.name.split(".").pop() || "").toUpperCase().slice(0, 5) || "FILE";
  return { id: newId("f"), name: file.name, size: file.size, type: file.type, ext };
}

/**
 * Store an upload in this browser and return the reference the draft keeps. Only for files
 * the backend has no place for yet (an oath recording, a paper-signed copy): a case document
 * is sent to the case and never stored here (`holdUpload`).
 */
export async function storeUpload(file: File): Promise<StoredFileRef> {
  const ref = fileRefFor(file);
  const stored: StoredFile = { ...ref, blob: file, createdAt: new Date().toISOString() };
  await getRepository().putFile(stored);
  return ref;
}

/** Every file id a draft references (intake, list of documents, signed copy). */
export function draftFileIds(draft: FilingDraft): string[] {
  const ids: string[] = [];
  const push = (ref: StoredFileRef | null | undefined) => {
    if (ref) ids.push(ref.id);
  };
  for (const g of draft.intake.cheques) g.slots.forEach((s) => push(s.file));
  for (const g of draft.intake.notices) g.slots.forEach((s) => push(s.file));
  for (const g of draft.intake.parties) g.slots.forEach((s) => push(s.file));
  draft.intake.supporting.forEach((s) => push(s.file));
  for (const g of draft.documents) g.docs.forEach((d) => push(d.file));
  Object.values(draft.sign.oaths ?? {}).forEach((o) => push(o.video?.file));
  push(draft.sign.signedCopy);
  return ids;
}

/** Delete a draft and every file only it referenced. */
export async function deleteDraftWithFiles(id: string): Promise<void> {
  const repo = getRepository();
  const draft = await repo.getDraft(id);
  await repo.deleteDraft(id);
  if (draft) await repo.deleteFiles(draftFileIds(draft));
}
