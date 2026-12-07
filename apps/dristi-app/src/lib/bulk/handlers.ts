/**
 * What each bulk endpoint does, apart from where it keeps things. The routes under
 * `app/api/bulk/` call these with the server's store; where the server cannot write, the
 * screens call the same functions in the browser with the browser's store
 * (`components/bulk/api.ts`, `bulkFetch`). One set of rules either way.
 */

import { documentText } from "./doc-text";
import { caseDocText, extractCase } from "./case-doc";
import {
  applyFix,
  attachToSlot,
  batchView,
  caseView,
  changePart,
  clubBatches,
  draftForScreen,
  editable,
  payCases,
  removeCase,
  replaceDraft,
  roundsFor,
  signable,
  signCases,
  summarise,
  type Part,
} from "./actions.server";
import { aiModeFrom } from "./ai-review";
import type { ApiBatchRequest, ApiBatchResponse, ApiDocument } from "./contract";
import { localizeCaseNumber } from "@/lib/court/localize";
import { newId } from "@/lib/filing/data";
import { buildBatch, formattingOnly, takesBatchText, validateRequest, writeFacts } from "./intake";
import { applyParties, type BatchParties } from "./parties";
import { caseFlags } from "./scrutiny";
import { draftNumber, type BulkStore, type FileMeta } from "./store";
import { SCALE_SCENARIOS, sandboxPush, type ScaleScenario } from "./sandbox-scale";
import type { Batch, BulkSignMethod, NotCreated } from "./types";
import type { FilingDraft, StoredFileRef } from "@/lib/filing/types";

/** A handler's answer: JSON with a status, or a stored file. */
export type Reply =
  | { status: number; json: unknown }
  | { status: number; file: { bytes: Uint8Array; meta: FileMeta } };

const ok = (json: unknown, status = 200): Reply => ({ status, json });
const fail = (error: string, status: number, details?: string[]): Reply => ({
  status,
  json: details ? { error, details } : { error },
});

/* ───────────────────────────── Batches ───────────────────────────── */

export async function listSummaries(store: BulkStore): Promise<Reply> {
  const all = await store.listBatches();
  return ok(all.map((b) => summarise(b, all)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
}

/* ───────────────────────────── Not created yet ───────────────────────────── */

/** What the setup screens keep of an upload left before Create (BLK-10m). */
export type SetupBody = Omit<Extract<NotCreated, { kind: "excel" }>, "kind" | "setupId"> & {
  client: string;
};

const setupOf = (b: Batch, setupId: string) =>
  b.notCreated?.kind === "excel" && b.notCreated.setupId === setupId;

/**
 * Keep an upload's setup as an unfinished batch in the list, or bring the one kept up to
 * date. It gets its B-number when first kept, so the list can name it.
 */
export async function saveSetup(
  store: BulkStore,
  setupId: string,
  body: SetupBody,
): Promise<Reply> {
  const notCreated: NotCreated = {
    kind: "excel",
    setupId,
    path: body.path,
    where: body.where,
    draft: body.draft,
    ...(body.upload ? { upload: body.upload } : {}),
  };
  const source = {
    kind: "excel" as const,
    system: "Excel upload",
    ...(body.upload?.fileName ? { reference: body.upload.fileName } : {}),
  };
  const all = await store.listBatches();
  // Created already: a save that arrives late changes nothing.
  const made = all.find((b) => b.setupId === setupId && !b.notCreated);
  if (made) return fail("This upload is already a batch.", 409);
  const kept = all.find((b) => setupOf(b, setupId));
  if (kept) {
    const out = await store.updateBatch(kept.id, (b) => ({
      ...b,
      client: body.client || b.client,
      source,
      notCreated,
    }));
    return ok({ batchId: out!.id, batchNumber: out!.number });
  }
  const now = new Date().toISOString();
  const saved = await store.insertBatch({
    id: newId("batch"),
    source,
    client: body.client,
    createdAt: now,
    updatedAt: now,
    cases: [],
    payments: [],
    signings: [],
    clubbedInto: null,
    clubbedFrom: [],
    openedAt: now,
    notCreated,
  });
  return ok({ batchId: saved.id, batchNumber: saved.number }, 201);
}

/** The link's page: what the representative swears to, for which batch (`OathLink`). */
export async function getOath(store: BulkStore, batchId: string): Promise<Reply> {
  const batch = await store.getBatch(batchId);
  if (!batch || batch.notCreated) return fail("This batch could not be found.", 404);
  const rep = (batch.common?.complainants ?? batch.cases[0]?.draft.complainants ?? [])[0]?.rep;
  return ok({
    batchNumber: batch.number,
    client: batch.client,
    cases: batch.cases.filter((c) => c.draft.status !== "filed").length,
    representative: rep?.name ? { name: rep.name, designation: rep.designation } : null,
    takenAt: batch.oath?.takenAt ?? null,
  });
}

/** The representative's recording, from the link: the oath is in. */
export async function recordOath(
  store: BulkStore,
  batchId: string,
  file: File | null,
  by: string,
): Promise<Reply> {
  if (!file) return fail("No recording.", 400);
  const ref = await store.saveFile(new Uint8Array(await file.arrayBuffer()), file.name, file.type);
  const out = await store.updateBatch(batchId, (b) => ({
    ...b,
    oath: { ...b.oath, takenAt: new Date().toISOString(), video: ref, by },
  }));
  if (!out) return fail("This batch could not be found.", 404);
  return ok({ takenAt: out.oath?.takenAt });
}

/** A push waiting for Facts of the case and Create: what was sent, for the preview (§3). */
export async function getPush(store: BulkStore, batchId: string): Promise<Reply> {
  const batch = await store.getBatch(batchId);
  if (!batch) return fail("This batch could not be found.", 404);
  if (batch.notCreated?.kind !== "api") return fail("This batch is already created.", 409);
  // Opening it is what clears its notification, as opening a created batch does.
  if (batch.openedAt === null)
    await store.updateBatch(batchId, (b) => ({ ...b, openedAt: new Date().toISOString() }));
  return ok({
    batchId: batch.id,
    batchNumber: batch.number,
    client: batch.client,
    source: batch.source,
    request: batch.notCreated.request,
  });
}

/**
 * Create a pushed batch with the facts chosen for it (§3.5): each case without its own
 * text gets the batch's, or every case does when the filer chose that. The cases were
 * built on arrival; from here the steps are the same as for an Excel file.
 */
export async function createPush(
  store: BulkStore,
  batchId: string,
  body: {
    detailsFormat?: ApiBatchRequest["detailsFormat"];
    factsFor?: ApiBatchRequest["factsFor"];
  },
): Promise<Reply> {
  let problem: string | null = null;
  const out = await store.updateBatch(batchId, (b) => {
    if (b.notCreated?.kind !== "api") {
      problem = "This batch is already created.";
      return null;
    }
    const sent = b.notCreated.request.cases;
    const format = body.detailsFormat;
    b.cases.forEach((bc, i) => {
      const c = sent[i];
      const written = c ? body.factsFor?.[c.reference.trim()] : undefined;
      if (written) {
        bc.draft.adr.otherDetails = formattingOnly(written);
        bc.draft.adr.detailsFormat = undefined;
      } else if (
        c &&
        format &&
        format.html.replace(/<[^>]*>|&nbsp;/g, "").trim() &&
        takesBatchText(format, c)
      )
        writeFacts(bc.draft, format);
    });
    const { notCreated: _done, ...created } = b;
    void _done;
    return { ...created, openedAt: b.openedAt ?? new Date().toISOString() };
  });
  if (problem) return fail(problem, 409);
  if (!out) return fail("This batch could not be found.", 404);
  return ok({ batchId: out.id, batchNumber: out.number });
}

/** The kept setup, to reopen it in the tab Continue opens. */
export async function getSetup(store: BulkStore, setupId: string): Promise<Reply> {
  const kept = (await store.listBatches()).find((b) => setupOf(b, setupId));
  if (!kept || kept.notCreated?.kind !== "excel")
    return fail("This upload could not be found.", 404);
  return ok({ batchId: kept.id, batchNumber: kept.number, ...kept.notCreated });
}

/** Delete a batch that is not created yet, from the list's Delete. Created batches stay. */
export async function deleteNotCreated(store: BulkStore, batchId: string): Promise<Reply> {
  const batch = await store.getBatch(batchId);
  if (!batch) return fail("This batch could not be found.", 404);
  if (!batch.notCreated) return fail("A created batch can't be deleted here.", 409);
  await store.deleteBatch(batchId);
  return ok({ deleted: batch.number });
}

export type CreateBody = {
  /** The setup this upload was made in: an unfinished batch kept for it becomes the batch. */
  setupId?: string;
  /**
   * The file again for a created batch (BLK-40): the batch's drafts are replaced by the
   * new file's cases, and its filed cases stay. Rows are not matched to existing cases.
   */
  replaceBatchId?: string;
  request: ApiBatchRequest;
  fileName: string;
  /** "documents": cases read from one document each, and reviewed (AI-assisted upload). */
  from?: "excel" | "documents";
  /** For case documents: each case's original file and its text, by case reference. */
  originals?: Record<string, { file: StoredFileRef; text: string | null }>;
  /**
   * The batch's complainants, advocates and their documents as entered on the setup
   * screens (`BLK-05`): put on every case in place of the request's complainant block.
   */
  parties?: BatchParties;
};

/** An Excel upload, already parsed and mapped in the browser into the API's shape. */
export async function createBatch(store: BulkStore, body: CreateBody): Promise<Reply> {
  const { request, fileName, from, originals, parties } = body;
  const errors = validateRequest(request);
  if (errors.length) return fail("Not a valid batch.", 422, errors);
  const source =
    from === "documents"
      ? { kind: "documents" as const, system: "Case documents", reference: fileName }
      : { kind: "excel" as const, system: "Excel upload", reference: fileName };
  const built = await buildBatch(request, source, async () => null);
  for (const bc of built.cases) {
    if (parties) {
      applyParties(bc.draft, parties);
      // The names come from the Bar register on the setup screen, not from a request.
      bc.unknownBar = [];
      // A case given the batch's facts gets them again with its real parties in place.
      if (request.detailsFormat && bc.draft.adr.detailsFormat)
        writeFacts(bc.draft, request.detailsFormat);
    }
    const o = originals?.[bc.reference];
    if (!o) continue;
    bc.original = o.file;
    bc.docText = { ...bc.docText, [o.file.id]: o.text };
  }
  if (parties)
    built.common = { ...parties, adr: request.adr ?? built.cases[0]?.draft.adr.adr ?? "" };
  if (body.replaceBatchId) {
    let problem: string | null = null;
    const out = await store.updateBatch(body.replaceBatchId, (b) => {
      if (b.notCreated || b.clubbedInto) {
        problem = "This batch can't be uploaded again.";
        return null;
      }
      // Only cases already filed are not touched; drafts and signed cases go (BLK-40).
      const filed = b.cases.filter((c) => c.draft.status === "filed");
      return {
        ...b,
        source: { ...b.source, reference: fileName },
        cases: [...filed, ...built.cases],
        ...(built.common ? { common: built.common } : {}),
      };
    });
    if (problem) return fail(problem, 409);
    if (!out) return fail("This batch could not be found.", 404);
    return ok({ batchId: out.id, batchNumber: out.number }, 201);
  }
  if (body.setupId) built.setupId = body.setupId;
  // The unfinished batch kept for this upload becomes the batch, keeping its number.
  const kept = body.setupId
    ? (await store.listBatches()).find((b) => setupOf(b, body.setupId!))
    : undefined;
  if (kept) {
    const out = await store.updateBatch(kept.id, (b) => ({ ...built, id: b.id, number: b.number }));
    return ok({ batchId: out!.id, batchNumber: out!.number }, 201);
  }
  const batch = await store.insertBatch(built);
  return ok({ batchId: batch.id, batchNumber: batch.number }, 201);
}

/* ───────────────────────────── Bulk Filing API v1 ───────────────────────────── */

/**
 * A litigation system's push (`POST /api/bulk/v1/batches`): validated, its documents
 * fetched from the sender and kept, and the cases held as one batch of drafts.
 */
export async function receivePush(store: BulkStore, body: unknown, origin: string): Promise<Reply> {
  const errors = validateRequest(body);
  if (errors.length) return fail("Not a valid batch.", 422, errors);
  const request = body as ApiBatchRequest;
  const fetchDocument = async (doc: ApiDocument) => {
    try {
      const res = await fetch(doc.url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const type = (
        doc.contentType ||
        res.headers.get("content-type") ||
        "application/octet-stream"
      ).split(";")[0];
      const ref = await store.saveFile(bytes, doc.name, type);
      return { ...ref, text: documentText(bytes, type) };
    } catch {
      return null;
    }
  };
  const built = await buildBatch(
    request,
    {
      kind: "api",
      system: request.source.system,
      reference: request.source.reference,
      sentBy: request.source.sentBy,
    },
    fetchDocument,
  );
  // A push is not a batch yet: it starts at Facts of the case and is created there (§3).
  // Its cases are built now, so the documents the sender listed are fetched while they
  // can be.
  built.notCreated = { kind: "api", request };
  const batch = await store.insertBatch(built);
  const response: ApiBatchResponse = {
    batchId: batch.id,
    batchNumber: batch.number,
    receivedAt: batch.createdAt,
    url: `${origin}/filings/bulk/${batch.id}`,
    cases: batch.cases.map((c) => ({ reference: c.reference, caseId: c.id, status: "draft" })),
  };
  return ok(response, 201);
}

/**
 * Sandbox: a client's system pushes one of the 300-case scenarios (`sandbox-scale.ts`),
 * exactly as a real push arrives, so the API path can be seen at scale.
 */
export async function sandboxPushScenario(
  store: BulkStore,
  scenario: string,
  origin: string,
): Promise<Reply> {
  if (!SCALE_SCENARIOS.some((s) => s.id === scenario))
    return fail("Unknown sandbox scenario.", 400);
  return receivePush(store, sandboxPush(scenario as ScaleScenario), origin);
}

/** The sender's view of what it has pushed (`GET /api/bulk/v1/batches`). */
export async function pushedBatches(store: BulkStore): Promise<Reply> {
  const all = await store.listBatches();
  return ok(
    all.map((b) => ({
      batchId: b.id,
      batchNumber: b.number,
      receivedAt: b.createdAt,
      source: b.source,
      clubbedInto: b.clubbedInto,
      cases: b.cases.map((c) => ({
        reference: c.reference,
        caseId: c.id,
        status: c.draft.status,
        // In the deployment's own numbering, as the court's screens show it.
        caseFileNumber: c.draft.sign.caseFileNumber
          ? localizeCaseNumber(c.draft.sign.caseFileNumber, "gujarat")
          : null,
      })),
    })),
  );
}

export async function getBatchView(
  store: BulkStore,
  batchId: string,
  aiRaw: string | null,
): Promise<Reply> {
  const ai = aiModeFrom(aiRaw);
  const all = await store.listBatches();
  let batch = all.find((b) => b.id === batchId);
  if (!batch) return fail("This batch could not be found.", 404);
  // Opening a pushed batch is what clears its notification.
  if (batch.openedAt === null) {
    const at = new Date().toISOString();
    batch =
      (await store.updateBatch(batchId, (b) =>
        b.openedAt === null ? { ...b, openedAt: at } : null,
      )) ?? batch;
  }
  return ok(batchView(batch, all, ai));
}

/** Every case's draft in a batch, at once. */
export async function batchDrafts(store: BulkStore, batchId: string): Promise<Reply> {
  const batch = await store.getBatch(batchId);
  if (!batch) return fail("This batch could not be found.", 404);
  return ok({ drafts: Object.fromEntries(batch.cases.map((c) => [c.id, c.draft])) });
}

/** Club batches the filer chose into a new one; the originals close. */
export async function club(store: BulkStore, batchIds: string[]): Promise<Reply> {
  let problem: string | null = null;
  try {
    const result = await store.applyBatches((all) => {
      const out = clubBatches(all, batchIds, new Date().toISOString());
      if ("error" in out) {
        problem = out.error;
        throw new Error(out.error);
      }
      return out;
    });
    return ok({ batchId: result.id, batchNumber: result.number });
  } catch {
    return fail(problem ?? "Could not club these batches.", 409);
  }
}

/* ───────────────────────────── Actions ───────────────────────────── */

export type Action =
  | { action: "fix"; caseId: string; path: string; value: string; everyCase?: boolean }
  | { action: "skip"; caseId: string; flagId: string }
  | { action: "unskip"; caseId: string; flagId: string }
  | { action: "skip-rule"; rule: string }
  | { action: "declare-no-contact"; caseId: string; accusedId: string }
  | { action: "part"; caseId: string; op: "add" | "remove"; part: Part; accused?: number }
  | { action: "sign"; caseIds: string[]; method: BulkSignMethod; round?: number }
  | { action: "pay"; caseIds: string[] }
  | { action: "remove"; caseId: string }
  | { action: "oath-send" }
  | { action: "oath-taken" };

const METHODS: BulkSignMethod[] = ["mobile-otp", "dsc", "aadhaar", "upload"];

/** What the filer does to a batch: fix, skip, declare, add or remove a part, sign, pay. */
export async function act(
  store: BulkStore,
  batchId: string,
  body: Action & { ai?: string },
): Promise<Reply> {
  // The AI setting of the screen that sent this (`?ai=`), returned with the batch.
  const ai = aiModeFrom(body.ai);
  let problem: string | null = null;

  // Fixes may need a lookup (IFSC, pincode), so they are prepared before the write.
  const saved = await store
    .updateBatch(batchId, (batch) => {
      if (batch.clubbedInto) {
        problem = "This batch was clubbed into another and is closed.";
        return null;
      }
      const at = new Date().toISOString();
      switch (body.action) {
        case "skip":
        case "unskip": {
          const bc = batch.cases.find((c) => c.id === body.caseId);
          if (!bc) return null;
          bc.skipped =
            body.action === "skip"
              ? [...new Set([...bc.skipped, body.flagId])]
              : bc.skipped.filter((id) => id !== body.flagId);
          return batch;
        }
        case "skip-rule": {
          for (const bc of batch.cases) {
            if (bc.draft.status === "filed" || bc.signedWith) continue;
            const ids = caseFlags(bc)
              .filter((f) => f.level === "soft" && f.rule === body.rule)
              .map((f) => f.id);
            bc.skipped = [...new Set([...bc.skipped, ...ids])];
          }
          return batch;
        }
        case "part": {
          const bc = batch.cases.find((c) => c.id === body.caseId);
          if (!bc) return null;
          // A change voids signatures (LIFE-13); signed and filed cases are not offered it.
          if (bc.signedWith || bc.draft.status === "filed") {
            problem = "A signed or filed case cannot be changed here.";
            return null;
          }
          problem = changePart(bc.draft, body.op, body.part, body.accused ?? 0);
          return problem ? null : batch;
        }
        case "remove": {
          problem = removeCase(batch, body.caseId);
          return problem ? null : batch;
        }
        case "declare-no-contact": {
          const bc = batch.cases.find((c) => c.id === body.caseId);
          if (!bc) return null;
          bc.noContactDeclared = [...new Set([...bc.noContactDeclared, body.accusedId])];
          return batch;
        }
        case "sign": {
          if (!METHODS.includes(body.method)) {
            problem = "Unknown signing method.";
            return null;
          }
          const ready = signable(batch).filter((c) => body.caseIds.includes(c.id));
          if (ready.length === 0) {
            problem = "None of these cases can be signed now.";
            return null;
          }
          signCases(ready, body.method, at);
          batch.signings.push({
            method: body.method,
            at,
            caseIds: ready.map((c) => c.id),
            rounds: roundsFor(body.method, ready.length),
          });
          return batch;
        }
        case "oath-send": {
          batch.oath = { ...batch.oath, sentAt: at };
          return batch;
        }
        case "oath-taken": {
          // Sandbox: marked taken without a recording, as individual filing's shortcut does.
          batch.oath = { ...batch.oath, takenAt: at, video: null };
          return batch;
        }
        case "pay": {
          // As in individual filing, the court fee waits for the oath.
          if (!batch.oath?.takenAt) {
            problem = "The complainant's oath isn't in yet.";
            return null;
          }
          const cases = batch.cases.filter(
            (c) => body.caseIds.includes(c.id) && c.signedWith && c.draft.status !== "filed",
          );
          if (cases.length === 0) {
            problem = "None of these cases is signed and unpaid.";
            return null;
          }
          payCases(batch, cases, at);
          return batch;
        }
        default:
          return null;
      }
    })
    .catch((e: Error) => {
      problem = e.message;
      return null;
    });

  if (body.action === "fix") {
    if (!editable(body.path)) return fail("That field cannot be changed here.", 400);
    const all = await store.listBatches();
    const batch = all.find((b) => b.id === batchId);
    if (!batch) return fail("This batch could not be found.", 404);
    const targets = body.everyCase
      ? batch.cases.filter((c) => c.draft.status !== "filed" && !c.signedWith)
      : batch.cases.filter((c) => c.id === body.caseId);
    // Work out the fixed drafts first (lookups are async), then write them in one go.
    const fixed = new Map<string, (typeof targets)[number]["draft"]>();
    for (const bc of targets) {
      const d = structuredClone(bc.draft);
      await applyFix(d, body.path, body.value);
      fixed.set(bc.id, d);
    }
    const out = await store.updateBatch(batchId, (b) => {
      for (const bc of b.cases) {
        const d = fixed.get(bc.id);
        // An edit voids signatures (LIFE-13); only unsigned cases are offered for fixing.
        if (d && !bc.signedWith) {
          bc.draft = d;
          // Stating the delivery answers the "not known yet" the sender left.
          const notice = /^notices\.(\d+)\.delivered$/.exec(body.path);
          if (notice) bc.unknownService = bc.unknownService.filter((i) => i !== Number(notice[1]));
          // Answering a yes/no the sender left out clears it.
          if (bc.unstated) bc.unstated = bc.unstated.filter((p) => p !== body.path);
          // A bar number fixed on one case is the batch's advocate on every case.
          if (/^advocates\./.test(body.path)) bc.unknownBar = [];
        }
      }
      return b;
    });
    const after = await store.listBatches();
    return ok(batchView(out!, after, ai));
  }

  if (problem) return fail(problem, 409);
  if (!saved) return fail("This batch or case could not be found.", 404);
  // The last case gone, the batch goes with it (BLK-08b).
  const kept = saved as Batch;
  if (body.action === "remove" && kept.cases.length === 0) {
    await store.deleteBatch(kept.id);
    return ok({ deleted: kept.number });
  }
  const all = await store.listBatches();
  return ok(batchView(kept, all, ai));
}

/* ───────────────────────────── One case ───────────────────────────── */

/** One case of a batch, whole: its draft, for the single filing's sections. */
export async function getCase(store: BulkStore, batchId: string, caseId: string): Promise<Reply> {
  const batch = await store.getBatch(batchId);
  if (!batch) return fail("This batch could not be found.", 404);
  const at = batch.cases.findIndex((c) => c.id === caseId);
  if (at < 0) return fail("This case isn't in this batch.", 404);
  const bc = batch.cases[at];
  return ok({
    batchNumber: batch.number,
    draftNumber: draftNumber(batch, bc, at),
    draft: draftForScreen(bc),
    prev: batch.cases[at - 1]?.id ?? null,
    next: batch.cases[at + 1]?.id ?? null,
    index: at,
    total: batch.cases.length,
  });
}

/** Save the case's draft as the filing sections left it. */
export async function putCase(
  store: BulkStore,
  batchId: string,
  caseId: string,
  body: { draft?: FilingDraft } | null,
): Promise<Reply> {
  if (!body?.draft) return fail("No draft sent.", 400);
  let problem: string | null = "This case isn't in this batch.";
  const saved = await store.updateBatch(batchId, (batch) => {
    const bc = batch.cases.find((c) => c.id === caseId);
    if (!bc) return null;
    problem = replaceDraft(bc, body.draft!);
    return problem ? null : batch;
  });
  if (!saved) return fail("This batch could not be found.", 404);
  if (problem) return fail(problem, 409);
  return ok({ ok: true });
}

/* ───────────────────────────── Files ───────────────────────────── */

export async function getFile(store: BulkStore, fileId: string): Promise<Reply> {
  const file = await store.readFile(fileId);
  return file ? { status: 200, file } : fail("Not found", 404);
}

/** An upload made in the filing sections, under the id the screen gave it. */
export async function putFile(store: BulkStore, fileId: string, file: File | null): Promise<Reply> {
  if (await store.readFile(fileId)) return fail("That file is already stored.", 409);
  if (!file) return fail("No file sent.", 400);
  try {
    return ok(
      await store.saveFileAs(
        fileId,
        new Uint8Array(await file.arrayBuffer()),
        file.name,
        file.type,
      ),
    );
  } catch (e) {
    return fail((e as Error).message, 400);
  }
}

/** A document added on the batch's Documents screen, aimed at a case and its slot. */
export async function attach(
  store: BulkStore,
  batchId: string,
  input: { file: File | null; caseId: string; slotKey: string; poor?: boolean; ai: string | null },
): Promise<Reply> {
  if (!input.file) return fail("No file.", 400);
  const bytes = new Uint8Array(await input.file.arrayBuffer());
  const ref = await store.saveFile(bytes, input.file.name, input.file.type);
  const text = documentText(bytes, input.file.type);
  const ai = aiModeFrom(input.ai);
  let done = false;
  const saved = await store.updateBatch(batchId, (batch) => {
    const bc = batch.cases.find((c) => c.id === input.caseId);
    if (!bc || bc.signedWith || bc.draft.status === "filed") return null;
    done = attachToSlot(bc, input.slotKey, ref, input.poor);
    if (done) bc.docText = { ...bc.docText, [ref.id]: text };
    return done ? batch : null;
  });
  if (!saved || !done) return fail("That case or document slot is not open.", 409);
  return ok(batchView(saved, await store.listBatches(), ai));
}

/** A one-page PDF the sandbox files into slots: small, valid, and the same every time. */
const SANDBOX_PDF = new TextEncoder().encode(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

export type SandboxDocs = "all" | "most" | "issues";

/**
 * Sandbox, at scale: the batch's documents filed in one go on the server, so 300 cases
 * don't take 1,800 uploads. `all` fills every required slot; `most` leaves one or two out
 * in roughly one case in seven; `issues` fills them all and marks one scan in twenty too
 * blurry to read.
 */
export async function sandboxDocuments(
  store: BulkStore,
  batchId: string,
  scenario: SandboxDocs,
  aiRaw: string | null,
): Promise<Reply> {
  if (!["all", "most", "issues"].includes(scenario)) return fail("Unknown sandbox scenario.", 400);
  const ref = await store.saveFile(SANDBOX_PDF, "Sandbox document.pdf", "application/pdf");
  let n = 0;
  const saved = await store.updateBatch(batchId, (batch) => {
    batch.cases.forEach((bc, i) => {
      if (bc.signedWith || bc.draft.status === "filed") return;
      const slots = caseView(bc, "").documents.filter((d) => d.required && !d.file && d.slotKey);
      slots.forEach((d, k) => {
        if (scenario === "most" && i % 7 === 3 && k >= slots.length - (i % 2 ? 2 : 1)) return;
        const poor = scenario === "issues" && (i * 7 + k) % 20 === 0;
        if (attachToSlot(bc, d.slotKey!, ref, poor)) n += 1;
      });
    });
    return n ? batch : null;
  });
  if (!saved) return fail("Every document is already in.", 409);
  return ok(batchView(saved, await store.listBatches(), aiModeFrom(aiRaw)));
}

const MAX_FILES = 200;

/** Case documents for the AI-assisted upload, each read for the sheet's fields and kept. */
export async function extract(
  store: BulkStore,
  files: File[],
  aiRaw: string | null,
): Promise<Reply> {
  // Reading documents is AI: with AI off or unavailable it says so and does nothing.
  if (aiModeFrom(aiRaw) !== "on")
    return fail("AI reading is not available. Upload an Excel file instead.", 409);
  if (!files.length) return fail("No files were sent.", 400);
  if (files.length > MAX_FILES) return fail(`At most ${MAX_FILES} documents at a time.`, 413);
  const cases = await Promise.all(
    files.map(async (f) => {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let text: string | null = null;
      try {
        text = await caseDocText(bytes, f.name, f.type);
      } catch {
        text = null;
      }
      const original = await store.saveFile(bytes, f.name, f.type);
      return { ...extractCase(f.name, text), original, text };
    }),
  );
  return ok({ cases });
}
