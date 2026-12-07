/**
 * Everything a filer does to a batch, applied on the server where the batch lives.
 *
 * Each action writes the same draft fields the single filing writes for the same act
 * (`components/filing/sections/sign-section.tsx` for signing and payment), so a case filed
 * from a batch carries the same record as one filed alone (PRD §1).
 */

import {
  blankAccused,
  blankAddressBlock,
  blankCheque,
  blankNotice,
  blankRepresentative,
  blankWitness,
  buildDocumentGroups,
  intakeChequeGroup,
  intakeNoticeGroup,
} from "@/lib/filing/blank";
import { newCaseFileNumber, newId, newPaymentRef } from "@/lib/filing/data";
import { DELIVERY_CHANNEL } from "@/lib/filing/options";
import {
  causeOfActionDate,
  draftTitle,
  feeBill,
  limitationView,
  signatories,
  totalChequeAmount,
} from "@/lib/filing/selectors";
import { GUJARAT_FEES } from "@/lib/court/fees";
import type { FilingDraft, StoredFileRef } from "@/lib/filing/types";

import type { AiMode } from "./ai-review";
import { caseFacts, type CaseFact } from "./case-fields";
import { resolveBar, resolveIfsc, resolvePin } from "./reference";
import { aboutDetails, progressState, type CaseState } from "./case-state";
import { draftNumber } from "./store";
import { caseFlags, caseStage, openFlags, type Flag } from "./scrutiny";
import {
  AADHAAR_DOCS_PER_OTP,
  SIGN_INSTRUMENT,
  type Batch,
  type BatchCommon,
  type BatchCase,
  type BulkSignMethod,
  type CaseStage,
} from "./types";

/** The deployment the bulk demo files in. */
export const FEES = GUJARAT_FEES;

/* ───────────────────────────── Views ───────────────────────────── */

export type CaseView = {
  id: string;
  /** "B7-R12": the batch, then the case's Excel row (BLK-04b). How the filer finds a case. */
  draftNumber: string;
  title: string;
  accused: string;
  /** The first cheque's number, to tell cases apart at a glance. */
  cheque: string;
  /** How many cheques the case is on; the row says "2 cheques" rather than the first. */
  cheques: number;
  amount: number;
  causeDate: string;
  /** Last day within the one-month limit, from the cause of action. */
  fileBy: string;
  elapsed: number | null;
  docs: { have: number; need: number };
  stage: CaseStage;
  flags: Flag[];
  /** Soft flags the filer skipped. */
  skipped: Flag[];
  fee: number;
  /** What the fee is made of, so Pay can show its basis (round 3: one unexplained sum). */
  feeParts: { court: number; condonation: number; process: number; delivery: number };
  signedWith: BulkSignMethod | null;
  receiptNumber: string | null;
  paymentRef: string | null;
  caseFileNumber: string | null;
  filedAt: string | null;
  documents: {
    group: string;
    name: string;
    required: boolean;
    file: StoredFileRef | null;
    slotKey: string | null;
    /** Added by the filer for this case alone (not a document the case's data calls for). */
    custom: boolean;
  }[];
  /** What the case's papers should show, for matching them on Documents. */
  facts: CaseFact[];
  /** The document the case was read from, with its text, for "Original document". */
  original: { file: StoredFileRef; text: string | null } | null;
};

export type BatchSummary = {
  id: string;
  number: string;
  source: Batch["source"];
  client: string;
  createdAt: string;
  updatedAt: string;
  clubbedInto: string | null;
  clubbedIntoNumber: string | null;
  clubbedFrom: string[];
  total: number;
  counts: Record<CaseStage, number>;
  /** Cases by where they stand, as every screen says it (`case-state.ts`). */
  states: Record<CaseState, number>;
  flagged: number;
  /** `null` while an API push is still unopened. */
  openedAt: string | null;
  /** Who the batch was sent to: the first advocate on its cases. */
  filingAdvocate: { name: string; barNumber: string } | null;
  /**
   * Set while the batch is not created yet (BLK-10m, §3 API): how it came, where it was
   * left in words, and where Continue goes. Absent on a created batch.
   */
  notCreated: { kind: "excel" | "api"; where: string; href: string } | null;
  /** The earliest last day to file among its cases not yet signed; `null` when none has one. */
  fileBy: string | null;
};

export type BatchView = BatchSummary & {
  /** Whether the AI review ran on these flags. */
  ai: AiMode;
  cases: CaseView[];
  payments: Batch["payments"];
  signings: Batch["signings"];
  /** Everyone on record for the complainant; the first is the filing advocate. */
  advocates: { name: string; barNumber: string }[];
  representative: { name: string; designation: string; mobile: string } | null;
  /** The complainant's oath for the batch (`BatchOath`); paying waits for it. */
  oath: {
    sentAt: string | null;
    takenAt: string | null;
    video: StoredFileRef | null;
    by: string | null;
  };
  /** Common details as filled, for the step's own pages (`BatchCommon`). */
  common: BatchCommon;
};

function addMonth(iso: string): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

export function caseView(bc: BatchCase, draft: string): CaseView {
  const flags = openFlags(bc);
  const every = caseFlags(bc);
  const d = bc.draft;
  const docs = d.documents.flatMap((g) => g.docs.map((doc) => ({ g, doc })));
  const required = docs.filter(({ doc }) => doc.required);
  const lim = limitationView(d);
  const cause = causeOfActionDate(d);
  const bill = feeBill(d, FEES);
  const condonation = bill.court
    .filter((l) => l.key === FEES.condonation.key)
    .reduce((n, l) => n + l.amount, 0);
  return {
    id: bc.id,
    draftNumber: draft,
    title: draftTitle(d),
    accused: d.accused
      .map((a) => a.name)
      .filter(Boolean)
      .join(", "),
    cheque: d.cheques[0]?.chequeNumber ?? "",
    cheques: d.cheques.length,
    amount: totalChequeAmount(d.cheques),
    causeDate: cause,
    fileBy: addMonth(cause),
    elapsed: lim.elapsed,
    docs: {
      have: required.filter(({ doc }) => doc.file).length,
      need: required.length,
    },
    stage: caseStage(bc, flags),
    flags,
    skipped: every.filter((f) => f.level === "soft" && bc.skipped.includes(f.id)),
    fee: d.sign.paidAmount ?? bill.total,
    feeParts: {
      court: bill.courtTotal - condonation,
      condonation,
      process: bill.processTotal,
      delivery: bill.deliveryTotal,
    },
    signedWith: bc.signedWith,
    receiptNumber: bc.receiptNumber,
    paymentRef: d.sign.paymentRef,
    caseFileNumber: d.sign.caseFileNumber,
    filedAt: d.filedAt,
    documents: docs.map(({ g, doc }) => ({
      group: g.title,
      name: doc.name,
      required: doc.required,
      file: doc.file,
      // A paper the filer added to this case alone is addressed by its own id, so the
      // batch's Documents grid can replace it like any slot.
      slotKey: doc.intakeKey ?? (doc.custom ? `custom:${doc.id}` : null),
      custom: !!doc.custom,
    })),
    facts: caseFacts(d),
    original: bc.original
      ? { file: bc.original, text: bc.docText?.[bc.original.id] ?? null }
      : null,
  };
}

function filingAdvocate(batch: Batch): BatchSummary["filingAdvocate"] {
  const a = batch.cases[0]?.draft.advocates[0];
  return a ? { name: a.name, barNumber: a.barNumber } : null;
}

export function summarise(batch: Batch, all: Batch[]): BatchSummary {
  const counts: Record<CaseStage, number> = {
    held: 0,
    ready: 0,
    signed: 0,
    filed: 0,
  };
  const states: Record<CaseState, number> = {
    fix: 0,
    docs: 0,
    check: 0,
    complete: 0,
    signed: 0,
    filed: 0,
  };
  let flagged = 0;
  // The earliest last day to file among the cases not yet signed, for Your filings.
  let fileBy: string | null = null;
  for (const bc of batch.cases) {
    if (bc.signedWith || bc.draft.status === "filed") continue;
    const by = addMonth(causeOfActionDate(bc.draft));
    if (by && (!fileBy || by < fileBy)) fileBy = by;
  }
  for (const bc of batch.cases) {
    const flags = openFlags(bc);
    const stage = caseStage(bc, flags);
    counts[stage] += 1;
    // Only the facts caseState reads. A full caseView per case (fees, limitation, every
    // flag) made this list take minutes on a few hundred cases.
    const required = bc.draft.documents.flatMap((g) => g.docs).filter((d) => d.required);
    states[
      progressState({
        stage,
        flags,
        docs: { have: required.filter((d) => d.file).length, need: required.length },
      })
    ] += 1;
    if (flags.length && bc.draft.status !== "filed" && !bc.signedWith) flagged += 1;
  }
  const into = batch.clubbedInto ? all.find((b) => b.id === batch.clubbedInto) : null;
  return {
    id: batch.id,
    number: batch.number,
    source: batch.source,
    client: batch.client,
    createdAt: batch.createdAt,
    updatedAt: batch.updatedAt,
    clubbedInto: batch.clubbedInto,
    clubbedIntoNumber: into?.number ?? null,
    clubbedFrom: batch.clubbedFrom,
    total: batch.cases.length,
    counts,
    states,
    flagged,
    openedAt: batch.openedAt === undefined ? batch.createdAt : batch.openedAt,
    filingAdvocate: filingAdvocate(batch),
    notCreated: notCreatedSummary(batch),
    fileBy,
  };
}

/** Where a batch not created yet was left, and where Continue takes the filer. */
function notCreatedSummary(batch: Batch): BatchSummary["notCreated"] {
  const n = batch.notCreated;
  if (!n) return null;
  if (n.kind === "api")
    return {
      kind: "api",
      where: "Facts of the case, then Create",
      href: `/filings/bulk/${batch.id}/start`,
    };
  return {
    kind: "excel",
    where: n.where,
    href: `/filings/bulk/upload/${encodeURIComponent(n.setupId)}/${n.path}`,
  };
}

export function batchView(batch: Batch, all: Batch[], ai: AiMode = "off"): BatchView {
  const first = batch.cases[0]?.draft;
  const rep = first?.complainants[0]?.rep;
  return {
    ...summarise(batch, all),
    ai,
    cases: batch.cases.map((bc, i) => caseView(bc, draftNumber(batch, bc, i))),
    payments: batch.payments,
    signings: batch.signings,
    advocates: (first?.advocates ?? []).map((a) => ({
      name: a.name,
      barNumber: a.barNumber,
    })),
    representative: rep?.name
      ? { name: rep.name, designation: rep.designation, mobile: rep.mobile }
      : null,
    oath: {
      sentAt: batch.oath?.sentAt ?? null,
      takenAt: batch.oath?.takenAt ?? null,
      video: batch.oath?.video ?? null,
      by: batch.oath?.by ?? null,
    },
    common: batch.common ?? {
      complainants: first?.complainants ?? [],
      advocates: first?.advocates ?? [],
      documents: first?.intake.parties ?? [],
      adr: first?.adr.adr ?? "",
    },
  };
}

/* ───────────────────────────── Fixes ───────────────────────────── */

/** Draft paths a scrutiny fix may write — and nothing else. */
const EDITABLE = [
  /^complainants\.\d+\.(entType|entName|entCinPan|name|mobile|age)$/,
  /^advocates\.\d+\.barNumber$/,
  /^witnesses\.\d+\.(fullName|designation)$/,
  /^witnesses\.\d+\.contacts\.0\.(mobile|email)$/,
  /^witnesses\.\d+\.addresses\.0\.addr\.(line1|city|pin)$/,
  /^accused\.\d+\.reps\.0\.(name|designation)$/,
  /^notices\.\d+\.(delivered|paymentStatus)$/,
  /^complainants\.\d+\.rep\.(mobile|name|age|designation)$/,
  /^complainants\.\d+\.(entAddr|res|rep\.addr)\.(line1|city|pin)$/,
  /^accused\.\d+\.(name|entType)$/,
  /^accused\.\d+\.contacts\.0\.(mobile|email)$/,
  /^accused\.\d+\.addresses\.\d+\.addr\.(line1|city|pin)$/,
  /^cheques\.\d+\.(dateOnCheque|amount|chequeNumber|ifsc|presentDate|returnDate|returnReason)$/,
  /^notices\.\d+\.(natureDebt|natureDebtOther|dispatchDate|modeService|deliveryDate|returnDate|nonDeliveryReason|partAmount)$/,
  /^jurisdiction\.(deposited|ifsc|payeePolice|drawerPolice|condonationReason)$/,
  /^notices\.\d+\.(tracking|replied)$/,
];

export function editable(path: string): boolean {
  return EDITABLE.some((re) => re.test(path));
}

function setPath(target: Record<string, unknown>, path: string, value: string) {
  const keys = path.split(".");
  let node: Record<string, unknown> = target;
  for (const k of keys.slice(0, -1)) {
    const next = node[k];
    if (next === null || typeof next !== "object") throw new Error("This field can't be changed.");
    node = next as Record<string, unknown>;
  }
  node[keys.at(-1)!] = value;
}

/** Write one value to a draft, then redo the lookups that hang off it. */
export async function applyFix(d: FilingDraft, path: string, raw: string): Promise<void> {
  let value = raw.trim();
  if (/\.(ifsc|entCinPan)$/.test(path)) value = value.toUpperCase();
  if (/\.(mobile)$/.test(path)) value = value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  if (/\.(pin|amount|partAmount|age|chequeNumber)$/.test(path)) value = value.replace(/[^\d]/g, "");
  if (/\.email$/.test(path)) value = value.toLowerCase();
  // A person responsible that does not exist yet is created by naming them.
  const rep = /^accused\.(\d+)\.reps\.0\./.exec(path);
  if (rep && d.accused[Number(rep[1])] && !d.accused[Number(rep[1])].reps.length) {
    d.accused[Number(rep[1])].reps.push(blankRepresentative());
  }
  setPath(d as unknown as Record<string, unknown>, path, value);

  const adv = /^advocates\.(\d+)\.barNumber$/.exec(path);
  if (adv) {
    const a = d.advocates[Number(adv[1])];
    a.barNumber = value.toUpperCase();
    a.name = resolveBar(a.barNumber) ?? "";
  }

  const cheque = /^cheques\.(\d+)\.ifsc$/.exec(path);
  if (cheque) {
    const q = d.cheques[Number(cheque[1])];
    const bank = await resolveIfsc(q.ifsc);
    q.bankName = bank?.bank ?? "";
    q.bankBranch = bank?.branch ?? "";
    q.ifscFetched = !!bank;
  }
  if (path === "jurisdiction.ifsc" || (path === "jurisdiction.deposited" && value === "yes")) {
    const bank = await resolveIfsc(d.jurisdiction.ifsc);
    d.jurisdiction.payeeBankName = bank?.bank ?? "";
    d.jurisdiction.payeeBankBranch = bank?.branch ?? "";
    d.jurisdiction.payeeFetched = !!bank;
  }
  const pin = /^(.*)\.pin$/.exec(path);
  if (pin) {
    const addrPath = pin[1].split(".");
    let node: Record<string, unknown> = d as unknown as Record<string, unknown>;
    for (const k of addrPath) node = node[k] as Record<string, unknown>;
    const place = await resolvePin(String(node.pin));
    node.district = place?.district ?? "";
    node.state = place?.state ?? "";
  }
  d.updatedAt = new Date().toISOString();
}

/* ───────────────────────────── Whole draft ───────────────────────────── */

/**
 * Save a case as the single filing's sections left it: they write the whole draft, as
 * they do in the browser. What the batch owns is kept from the stored copy, whatever the
 * screen sent: signing, payment and filing happen on the batch. Returns why not, or `null`.
 */
export function replaceDraft(bc: BatchCase, incoming: FilingDraft): string | null {
  const stored = bc.draft;
  // A change voids signatures (LIFE-13); signed and filed cases are not offered it.
  if (bc.signedWith || stored.status === "filed")
    return "A signed or filed case cannot be changed here.";
  if (!incoming || incoming.id !== stored.id) return "This is not that case's draft.";
  // The case's complainants and advocates are its own once the batch exists (PRD `BLK-06`).
  const next: FilingDraft = {
    ...incoming,
    sign: stored.sign,
    status: stored.status,
    filedAt: stored.filedAt,
    createdAt: stored.createdAt,
    scrutinyReturn: stored.scrutinyReturn,
  };
  next.documents = buildDocumentGroups(next);
  // An answer the sender did not give is answered once the screen sends one; until then
  // the stored default stays and the question stays open.
  const answered: string[] = [];
  for (const path of unanswered(bc)) {
    const value = getPath(next, path);
    if (value) answered.push(path);
    else if (value !== undefined)
      setPath(next as unknown as Record<string, unknown>, path, getPath(stored, path) ?? "");
  }
  bc.unstated = (bc.unstated ?? []).filter((p) => !answered.includes(p));
  bc.unknownService = bc.unknownService.filter((i) => !answered.includes(`notices.${i}.delivered`));
  bc.draft = next;
  return null;
}

/**
 * Answers the sender did not give, by draft path: yes/no questions left out of the file
 * (`unstated`) and notices whose delivery was not known yet. The draft holds a default
 * there, so the screen is sent them blank (`draftForScreen`) and they read as unanswered.
 */
export function unanswered(bc: BatchCase): string[] {
  return [...(bc.unstated ?? []), ...bc.unknownService.map((i) => `notices.${i}.delivered`)];
}

/** The case's draft as the filing sections should show it: unanswered questions blank. */
export function draftForScreen(bc: BatchCase): FilingDraft {
  const d = structuredClone(bc.draft);
  for (const path of unanswered(bc))
    if (getPath(d, path) !== undefined) setPath(d as unknown as Record<string, unknown>, path, "");
  return d;
}

function getPath(d: FilingDraft, path: string): string | undefined {
  let node: unknown = d;
  for (const k of path.split(".")) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[k];
  }
  return typeof node === "string" ? node : undefined;
}

/* ───────────────────────────── Documents ───────────────────────────── */

export function attachToSlot(
  bc: BatchCase,
  slotKey: string,
  ref: StoredFileRef,
  poor = false,
): boolean {
  const d = bc.draft;
  const slot = [...d.intake.cheques, ...d.intake.notices, ...d.intake.parties]
    .flatMap((g) => g.slots)
    .concat(d.intake.supporting)
    .find((s) => s.key === slotKey);
  if (!slot) return attachCustom(bc, slotKey, ref);
  slot.file = ref;
  slot.poor = poor;
  d.documents = buildDocumentGroups(d);
  d.updatedAt = new Date().toISOString();
  return true;
}

/**
 * A paper only this case has, from the batch's Documents grid (owner, 2026-11-12: add a
 * document there without leaving for the case). `custom:<id>` replaces the one with that
 * id; `new:<name>` adds one under the case's documents, as e-filing's "Add another
 * document" does, so the case's own Documents section and its file show it too.
 */
function attachCustom(bc: BatchCase, key: string, ref: StoredFileRef): boolean {
  const d = bc.draft;
  if (key.startsWith("custom:")) {
    const doc = d.documents.flatMap((g) => g.docs).find((x) => x.custom && x.id === key.slice(7));
    if (!doc) return false;
    doc.file = ref;
  } else if (key.startsWith("new:")) {
    const name = key.slice(4).trim();
    const group = d.documents.find((g) => g.id === "case");
    if (!name || !group) return false;
    group.docs.push({
      id: `doc_${Math.random().toString(36).slice(2, 10)}`,
      name,
      required: false,
      file: ref,
      quality: null,
      digital: false,
      custom: true,
    });
  } else return false;
  d.updatedAt = new Date().toISOString();
  return true;
}

/* ───────────────────────────── Sign and pay ───────────────────────────── */

/** Cases that may be signed now: nothing holds them and no soft flag is left open. */
/**
 * The cases that can be signed: nothing holds them and their documents are in. A warning
 * left on a case's details doesn't stop it (`readyToSign`, the screens' own rule).
 */
export function signable(batch: Batch): BatchCase[] {
  return batch.cases.filter(
    (bc) =>
      bc.draft.status !== "filed" &&
      !bc.signedWith &&
      openFlags(bc).every((f) => f.level !== "hold" && aboutDetails(f)) &&
      bc.draft.documents.flatMap((g) => g.docs).every((d) => !d.required || !!d.file),
  );
}

/**
 * Take a case out of its batch, for one that won't be filed (PM review, 2026-11-03: a
 * simple way to unblock the rest). Any case not yet filed can leave, signed ones included
 * (BLK-08); it is gone from the batch and every count. Returns the problem, or null when it
 * was removed. A batch left with no cases is the caller's to delete (BLK-08b).
 */
export function removeCase(batch: Batch, caseId: string): string | null {
  const at = batch.cases.findIndex((c) => c.id === caseId);
  if (at < 0) return "That case is not in this batch.";
  const bc = batch.cases[at];
  if (bc.draft.status === "filed") return "A filed case can't be removed.";
  batch.cases.splice(at, 1);
  return null;
}

/** How many OTP rounds a method needs for `n` cases. */
export function roundsFor(method: BulkSignMethod, n: number): number {
  return method === "aadhaar" ? Math.ceil(n / AADHAAR_DOCS_PER_OTP) : 1;
}

/**
 * Record every required signature on each case — complainant (through the authorised
 * representative) and advocate (`SIG-03`) — in one mode for all parties (`SIG-04`).
 * The oath Gujarat asks for at signing is not taken in bulk; whether it can be is open.
 */
export function signCases(cases: BatchCase[], method: BulkSignMethod, at: string): void {
  for (const bc of cases) {
    const d = bc.draft;
    const { complainants, advocates } = signatories(d, null, false, true);
    d.sign.mode = method === "upload" ? "upload" : "digital";
    d.sign.requestedAt = d.sign.requestedAt ?? at;
    for (const s of [...complainants, ...advocates]) {
      d.sign.signed[s.id] = { at, with: SIGN_INSTRUMENT[method] };
    }
    d.lastStep = "pay-fees";
    d.visited = [...new Set([...(d.visited ?? []), "sign" as const])];
    d.updatedAt = at;
    bc.signedWith = method;
  }
}

/**
 * One gateway transaction for the selected cases (PRD §4.2): the reference is recorded on
 * every case and each gets its own receipt, as an individually filed case would. Payment
 * completes filing, exactly as in the single flow.
 */
export function payCases(
  batch: Batch,
  cases: BatchCase[],
  at: string,
): { ref: string; amount: number } {
  const ref = newPaymentRef();
  let amount = 0;
  const serialBase = batch.payments.reduce((n, p) => n + p.caseIds.length, 0);
  cases.forEach((bc, i) => {
    const d = bc.draft;
    const bill = feeBill(d, FEES);
    amount += bill.total;
    d.sign.paid = true;
    d.sign.paidAt = at;
    d.sign.paidAmount = bill.total;
    d.sign.paymentRef = ref;
    d.sign.caseFileNumber = newCaseFileNumber().replace(
      /-(\d{6})-/,
      (_, s) => `-${String((Number(s) + i) % 1_000_000).padStart(6, "0")}-`,
    );
    d.sign.deliveryChannel = DELIVERY_CHANNEL;
    d.status = "filed";
    d.filedAt = at;
    d.updatedAt = at;
    bc.receiptNumber = `RCPT-${batch.number}-${String(serialBase + i + 1).padStart(3, "0")}`;
  });
  batch.payments.push({ ref, at, amount, caseIds: cases.map((c) => c.id) });
  return { ref, amount };
}

/* ───────────────────────────── Club ───────────────────────────── */

/**
 * Club open batches into a new one. Only batches for the same complainant may be clubbed
 * (whether a batch can mix complainants is PRD §8 Q10, open). Filed cases stay where they
 * are, with their receipts; the open cases move.
 */
export function clubBatches(
  all: Batch[],
  ids: string[],
  at: string,
): { all: Batch[]; result: Batch } | { error: string } {
  const picked = all.filter((b) => ids.includes(b.id));
  if (picked.length < 2) return { error: "Choose at least two batches." };
  if (picked.some((b) => b.clubbedInto))
    return { error: "A batch that was already clubbed is closed." };
  if (new Set(picked.map((b) => b.client)).size > 1)
    return { error: "Only batches for the same complainant can be clubbed." };
  const moving = picked.flatMap((b) => b.cases.filter((c) => c.draft.status !== "filed"));
  if (moving.length === 0) return { error: "Every case in these batches is already filed." };

  const result: Batch = {
    id: newId("batch"),
    number: "",
    source: {
      kind: "clubbed",
      system: "Clubbed",
      reference: picked.map((b) => b.number).join(", "),
    },
    client: picked[0].client,
    createdAt: at,
    updatedAt: at,
    cases: moving,
    payments: [],
    signings: [],
    clubbedInto: null,
    clubbedFrom: picked.map((b) => b.number),
    openedAt: at,
  };
  const next = all.map((b) => {
    if (!ids.includes(b.id)) return b;
    return {
      ...b,
      cases: b.cases.filter((c) => c.draft.status === "filed"),
      clubbedInto: result.id,
      updatedAt: at,
    };
  });
  next.push(result);
  return { all: next, result };
}

/* ───────────────────────────── Parts of a case ───────────────────────────── */

export type Part = "accused" | "address" | "cheque" | "notice" | "witness";

/**
 * Add or remove a part of a case, as the single filing's Add and remove do. A cheque
 * comes with its document slots, as at intake. Only the last of a kind is removed, so
 * the numbering and each cheque's documents stay in step; a case keeps at least one
 * accused (with one address), cheque and notice.
 */
export function changePart(
  d: FilingDraft,
  op: "add" | "remove",
  part: Part,
  accused = 0,
): string | null {
  const keep: Record<Part, number> = {
    accused: 1,
    address: 1,
    cheque: 1,
    notice: 1,
    witness: 0,
  };
  const list =
    part === "accused"
      ? d.accused
      : part === "address"
        ? d.accused[accused]?.addresses
        : part === "cheque"
          ? d.cheques
          : part === "notice"
            ? d.notices
            : d.witnesses;
  if (!list) return "No such accused.";
  if (op === "remove") {
    if (list.length <= keep[part]) return `A case needs at least ${keep[part]} ${part}.`;
    list.pop();
    if (part === "cheque") d.intake.cheques.pop();
    if (part === "notice") d.intake.notices.pop();
    d.documents = buildDocumentGroups(d);
    return null;
  }
  if (part === "accused") d.accused.push(blankAccused());
  else if (part === "address") d.accused[accused].addresses.push(blankAddressBlock());
  else if (part === "cheque") {
    d.cheques.push(blankCheque());
    d.intake.cheques.push(intakeChequeGroup(d.cheques.length));
  } else if (part === "notice") {
    d.notices.push(blankNotice());
    d.intake.notices.push(intakeNoticeGroup(d.notices.length));
  } else d.witnesses.push(blankWitness());
  // The documents follow the parts: a new cheque brings its cheque and memo, a new notice
  // its notice papers.
  d.documents = buildDocumentGroups(d);
  return null;
}
