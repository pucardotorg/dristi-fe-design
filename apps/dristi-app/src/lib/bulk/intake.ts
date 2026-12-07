/**
 * Intake: one `ApiBatchRequest` (an API push, or a parsed Excel file) becomes one batch of
 * ordinary filing drafts.
 *
 * Each case is built on `createBlankDraft`, the same factory a single filing starts from,
 * and filled field by field from the request. Nothing is inferred: a value is copied,
 * normalised by a stated rule (digits only, upper case, trimmed), or looked up from a
 * reference register (IFSC, pincode, bar number). A list value that is not in DRISTI's
 * list is still copied as sent, so scrutiny can hold it and say what it was.
 *
 * Derived values (cause of action, filing date, delay) are left empty for the selectors to
 * compute, exactly as in a single filing (PRD §3.5).
 */

import {
  blankComplainant,
  buildDocumentGroups,
  createBlankDraft,
  intakeChequeGroup,
  intakeNoticeGroup,
  intakePartyGroup,
  uid,
} from "@/lib/filing/blank";
import { newId } from "@/lib/filing/data";
import { PROGRESS_STEPS } from "@/lib/filing/selectors";
import type {
  Accused,
  Complainant,
  Address,
  AddressBlock,
  ChequeDetails,
  DemandNotice,
  FilingDraft,
  Representative,
  StoredFileRef,
} from "@/lib/filing/types";

import type {
  ApiAddress,
  ApiBatchRequest,
  ApiCase,
  ApiComplainant,
  ApiDocument,
  ApiRepresentative,
} from "./contract";
import { localizeCourtText } from "@/lib/court/localize";
import { generateDetails } from "@/lib/filing/detail-fields";
import { slotKeyFor } from "./contract";
import { COURT_DISTRICT, resolveBar, resolveIfsc, resolvePin } from "./reference";
import type { Batch, BatchCase, BatchSource } from "./types";

/** Digits only, without a leading +91 or 0: what the form's phone field holds. */
export function normalisePhone(raw: string | undefined): string {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

const upper = (s: string | undefined) => (s ?? "").trim().toUpperCase();
const trim = (s: string | undefined) => (s ?? "").trim();
const rupees = (s: string | undefined) => (s ?? "").replace(/[^\d.]/g, "").replace(/\.\d*$/, "");

/** Plain text as the filing's rich text holds it: one paragraph per line, escaped. */
function paragraphs(s: string | undefined): string {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return trim(s)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => `<p>${esc(l)}</p>`)
    .join("");
}

async function address(a: ApiAddress | undefined): Promise<Address> {
  const pin = (a?.pin ?? "").replace(/\D/g, "");
  const place = await resolvePin(pin);
  return {
    line1: trim(a?.line1),
    city: trim(a?.city),
    pin,
    district: place?.district ?? "",
    state: place?.state ?? "",
  };
}

async function representative(r: ApiRepresentative | undefined): Promise<Representative> {
  return {
    mobile: normalisePhone(r?.mobile),
    name: trim(r?.name),
    age: (r?.age ?? "").replace(/\D/g, ""),
    designation: trim(r?.designation),
    email: trim(r?.email).toLowerCase(),
    addr: await address(r?.address),
    gender: "",
    differentlyAbled: "",
  };
}

async function complainantFrom(src: ApiComplainant): Promise<Complainant> {
  const comp = blankComplainant();
  comp.pip = "no";
  comp.type = src.type;
  if (src.type === "institution") {
    comp.entType = trim(src.institutionType);
    comp.entName = trim(src.name);
    comp.entCinPan = upper(src.cinPan);
    comp.entPhone = normalisePhone(src.phone);
    comp.entEmail = trim(src.email).toLowerCase();
    comp.entAddr = await address(src.address);
    comp.rep = await representative(src.representative);
    // The verified number is the representative's: they sign for the institution.
    comp.mobile = comp.rep.mobile;
  } else {
    comp.name = trim(src.name);
    comp.age = (src.age ?? "").replace(/\D/g, "");
    comp.gender = (
      ["male", "female", "other"].includes(src.gender ?? "") ? src.gender : ""
    ) as Complainant["gender"];
    comp.mobile = normalisePhone(src.phone);
    comp.email = trim(src.email).toLowerCase();
    comp.res = await address(src.address);
  }
  // Bulk filing treats the filing advocate's standing link to the client as the mobile
  // verification (PRD §4.1, open).
  comp.verified = true;
  return comp;
}

/** Fetches one document the sender listed and stores it, with any text read from it; `null` when it cannot. */
export type FetchDocument = (
  doc: ApiDocument,
) => Promise<(StoredFileRef & { text?: string | null }) | null>;

async function buildDraft(
  req: ApiBatchRequest,
  c: ApiCase,
  fetchDocument: FetchDocument,
): Promise<{
  draft: FilingDraft;
  unknownBar: string[];
  fetchFailed: string[];
  unknownService: number[];
  unstated: string[];
  docText: Record<string, string | null>;
}> {
  const draft = createBlankDraft(newId("d"), null);
  const now = new Date().toISOString();

  /*
   * Complainants (LIT): the batch's own first, the same on every case, then any further
   * ones this case names. Each gets its own documents (ID card, vakalatnama).
   */
  const sources = [req.complainant, ...(c.complainants ?? [])];
  draft.complainants = await Promise.all(sources.map((src) => complainantFrom(src)));
  draft.intake.parties = draft.complainants.map((_, i) => intakePartyGroup(i + 1));

  /* Advocates — name from the bar register, never from the sender (ADV-4). Each appears
     for every complainant (ADV-2 defaults to all who are not in person). */
  const unknownBar: string[] = [];
  const everyone = draft.complainants.map((_, i) => i);
  draft.advocates = req.advocates.map((a) => {
    const barNumber = upper(a.barNumber);
    const name = resolveBar(barNumber);
    if (!name) unknownBar.push(barNumber);
    return { id: uid("adv"), forComplainants: everyone, barNumber, name: name ?? "" };
  });

  /* Accused (ACC). */
  draft.accused = await Promise.all(
    c.accused.map(async (a): Promise<Accused> => {
      const addresses: AddressBlock[] = await Promise.all(
        a.addresses.map(async (ad) => ({
          addr: await address(ad),
          police: trim(ad.policeStation),
        })),
      );
      // As sent; otherwise read from the addresses' districts.
      const inside =
        a.withinJurisdiction ?? addresses.some((b) => b.addr.district === COURT_DISTRICT);
      return {
        id: uid("acc"),
        type: a.type,
        name: trim(a.name),
        entType: a.type === "institution" ? trim(a.institutionType) : "",
        contacts: [{ mobile: normalisePhone(a.mobile), email: trim(a.email).toLowerCase() }],
        addresses: addresses.length ? addresses : [{ addr: await address(undefined), police: "" }],
        reps:
          a.type === "institution"
            ? await Promise.all((a.personsResponsible ?? []).map(representative))
            : [],
        jurisdiction: inside ? "yes" : "no",
        // Bulk keeps this declaration on the batch case (`noContactDeclared`).
        contactUnknownDeclaredAt: null,
      };
    }),
  );

  /* Cheques (CHQ), with one intake group of document slots each. */
  draft.cheques = await Promise.all(
    c.cheques.map(async (q): Promise<ChequeDetails> => {
      const ifsc = upper(q.ifsc);
      const bank = await resolveIfsc(ifsc);
      return {
        id: uid("chq"),
        dateOnCheque: trim(q.date),
        amount: rupees(q.amount),
        chequeNumber: (q.number ?? "").replace(/\D/g, "").padStart(6, "0").slice(-6),
        sameAsPrev: "no",
        ifsc,
        // The register's names when it knows the IFSC, as a fetch fills them in the filing;
        // otherwise the names sent, which the filer would have typed.
        bankName: bank?.bank ?? trim(q.bankName),
        bankBranch: bank?.branch ?? trim(q.bankBranch),
        accountNumber: trim(q.accountNumber),
        presentDate: trim(q.presentedOn),
        returnDate: trim(q.returnedOn),
        returnReason: trim(q.returnReason),
        ifscFetched: !!bank,
      };
    }),
  );
  draft.intake.cheques = draft.cheques.map((_, i) => intakeChequeGroup(i + 1));

  /* Demand notices (LDN). */
  const unknownService: number[] = [];
  const unstated: string[] = [];
  draft.notices = c.notices.map((n, i): DemandNotice => {
    if (n.delivered === null) unknownService.push(i);
    if (n.replied == null) unstated.push(`notices.${i}.replied`);
    const delivered = n.delivered === false ? "no" : "yes";
    return {
      id: uid("dn"),
      natureDebt: trim(n.natureOfDebt),
      // LDN-1a: kept only for an "other" debt, as the filing sends it only then.
      natureDebtOther: trim(n.natureOfDebt) === "other" ? trim(n.natureOfDebtOther) : "",
      dispatchDate: trim(n.dispatchedOn),
      modeService: trim(n.mode),
      tracking: trim(n.trackingNumber),
      delivered,
      deliveryDate: delivered === "yes" ? trim(n.deliveredOn) : "",
      // Asked only once the notice is delivered, as in the filing.
      replied: delivered === "yes" && n.replied ? "yes" : "no",
      returnDate: delivered === "no" ? trim(n.returnedOn) : "",
      nonDeliveryReason: delivered === "no" ? trim(n.nonDeliveryReason) : "",
      paymentStatus: n.payment.status,
      partAmount: n.payment.status === "part" ? rupees(n.payment.amount) : "",
    };
  });

  /* Jurisdiction (JUR). Cause of action and filing date stay empty: they are derived. */
  const j = c.jurisdiction;
  const payeeIfsc = upper(j.complainantBranchIfsc);
  // Not stated: read as deposited (the IFSC is kept and looked up), and held until answered.
  if (j.depositedInOwnAccount == null) unstated.push("jurisdiction.deposited");
  const own = j.depositedInOwnAccount !== false;
  const payee = own ? await resolveIfsc(payeeIfsc) : null;
  const others = (j.otherPendingCases ?? []).filter((o) => trim(o.court) || trim(o.caseNumber));
  draft.jurisdiction = {
    ...draft.jurisdiction,
    deposited: own ? "yes" : "no",
    ifsc: own ? payeeIfsc : "",
    payeeBankName: payee?.bank ?? (own ? trim(j.complainantBankName) : ""),
    payeeBankBranch: payee?.branch ?? (own ? trim(j.complainantBankBranch) : ""),
    payeeFetched: !!payee,
    payeePolice: own ? trim(j.complainantBranchPoliceStation) : "",
    drawerPolice: own ? "" : trim(j.drawerBranchPoliceStation),
    otherPending: (j.otherPending ?? others.length > 0) ? "yes" : "no",
    otherCases: others.length
      ? others.map((o) => ({ court: trim(o.court), caseNumber: trim(o.caseNumber) }))
      : [{ court: "", caseNumber: "" }],
    condonationReason: trim(c.condonationReason),
  };

  /* ADR and prayers (PRY). The prayers and affidavit keep the standard templates. */
  if (req.adr) draft.adr.adr = req.adr;
  const written = req.factsFor?.[trim(c.reference)];
  draft.adr.otherDetails = written ? formattingOnly(written) : paragraphs(c.otherDetails);
  if (trim(c.interimRelief)) draft.adr.interimRelief = paragraphs(c.interimRelief);
  if (trim(c.finalRelief)) draft.adr.finalRelief = paragraphs(c.finalRelief);
  if (trim(c.affidavit)) draft.affidavit = paragraphs(c.affidavit);

  /* Witnesses (WIT), 0..n. With none, the draft keeps the single blank row a filing starts with. */
  if (c.witnesses?.length) {
    draft.witnesses = await Promise.all(
      c.witnesses.map(async (w) => ({
        id: uid("wit"),
        fullName: trim(w.name),
        designation: trim(w.designation),
        age: (w.age ?? "").replace(/\D/g, ""),
        prove: trim(w.prove),
        contacts: [{ mobile: normalisePhone(w.mobile), email: trim(w.email).toLowerCase() }],
        addresses: [{ addr: await address(w.address), police: trim(w.address?.policeStation) }],
      })),
    );
  }

  draft.intake.notices = draft.notices.map((_, i) => intakeNoticeGroup(i + 1));

  /* Documents (DCM): fetched now, placed in the intake slot each code fills. */
  const fetchFailed: string[] = [];
  const docText: Record<string, string | null> = {};
  const slots = new Map(
    [...draft.intake.cheques, ...draft.intake.notices, ...draft.intake.parties]
      .flatMap((g) => g.slots)
      .concat(draft.intake.supporting)
      .map((s) => [s.key, s]),
  );
  for (const doc of c.documents ?? []) {
    const slot = slots.get(slotKeyFor(doc.code, doc.index ?? 1));
    if (!slot) continue;
    const got = await fetchDocument(doc);
    if (got) {
      const { text, ...ref } = got;
      slot.file = ref;
      docText[ref.id] = text ?? null;
    } else fetchFailed.push(doc.name || doc.code);
  }
  draft.documents = buildDocumentGroups(draft);

  // Every section was filled from the request, so each counts as opened.
  draft.visited = [
    ...PROGRESS_STEPS.filter((s) => s !== "sign"),
    "witnesses",
    "affidavit",
    "preview",
  ];
  draft.lastStep = "preview";
  /* PRY-1 from the batch's format, for a case that brought no additional details. Written
     last, so every value the format names is already on the draft. */
  if (req.detailsFormat && !written && takesBatchText(req.detailsFormat, c))
    writeFacts(draft, req.detailsFormat);

  draft.createdAt = now;
  draft.updatedAt = now;

  return { draft, unknownBar, fetchFailed, unknownService, unstated, docText };
}

/** Whether a case gets the batch's facts: it brought none, or the filer chose them for it. */
export function takesBatchText(
  format: NonNullable<ApiBatchRequest["detailsFormat"]>,
  c: { reference: string; otherDetails?: string },
): boolean {
  return (
    !!format.everyCase || !trim(c.otherDetails) || !!format.batchFor?.includes(trim(c.reference))
  );
}

/**
 * The batch's facts of the case (PRY-1) written for one case from its own details. Run
 * again once the batch's own complainants and advocates are on the case (`applyParties`):
 * written before, every complainant field stayed a blank (owner, 2026-11-10).
 */
export function writeFacts(
  draft: FilingDraft,
  format: NonNullable<ApiBatchRequest["detailsFormat"]>,
): void {
  const court = format.court;
  // A field with no value or several in this case stays unfilled, and the case is marked
  // Needs fixing until the filer writes it (BLK-10h).
  draft.adr.otherDetails = generateDetails(
    formattingOnly(format.html),
    draft,
    court ? (text) => localizeCourtText(text, court) : undefined,
    { single: true },
  );
  draft.adr.detailsFormat = format.id;
}

/**
 * A format's markup arrives over the API, so only plain formatting is kept — paragraphs,
 * line breaks, bold, italic and lists, with no attributes. Anything else is dropped and
 * its text kept, so nothing sent in can run in the page that shows the complaint.
 */
export function formattingOnly(html: string): string {
  return String(html ?? "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?([a-z0-9]+)\b[^>]*>/gi, (tag, name: string) => {
      const n = name.toLowerCase();
      if (!["p", "br", "b", "strong", "i", "em", "ol", "ul", "li"].includes(n)) return "";
      return tag.startsWith("</") ? `</${n}>` : `<${n}>`;
    });
}

/** Requests that are not a batch at all are refused before anything is stored. */
export function validateRequest(req: unknown): string[] {
  const r = req as Partial<ApiBatchRequest> | null;
  const errors: string[] = [];
  if (!r || typeof r !== "object") return ["The body is not a JSON object."];
  if (!r.source?.system) errors.push("source.system is required.");
  if (!r.complainant?.name) errors.push("complainant.name is required.");
  if (!Array.isArray(r.advocates)) errors.push("advocates must be a list.");
  if (!Array.isArray(r.cases) || r.cases.length === 0)
    errors.push("cases must be a non-empty list.");
  if (
    r.detailsFormat &&
    (typeof r.detailsFormat.html !== "string" || typeof r.detailsFormat.id !== "string")
  ) {
    errors.push("detailsFormat needs an id and html.");
  }
  const refs = new Set<string>();
  (r.cases ?? []).forEach((c, i) => {
    if (!c?.reference) errors.push(`cases[${i}].reference is required.`);
    else if (refs.has(c.reference)) errors.push(`cases[${i}].reference "${c.reference}" repeats.`);
    else refs.add(c.reference);
    if (!Array.isArray(c?.accused) || !Array.isArray(c?.cheques) || !Array.isArray(c?.notices)) {
      errors.push(`cases[${i}] needs accused, cheques and notices lists.`);
    }
    if (!c?.jurisdiction) errors.push(`cases[${i}].jurisdiction is required.`);
  });
  return errors;
}

/** Build a batch (not yet numbered or stored) from a validated request. */
export async function buildBatch(
  req: ApiBatchRequest,
  source: BatchSource,
  fetchDocument: FetchDocument,
): Promise<Omit<Batch, "number">> {
  const now = new Date().toISOString();
  const cases: BatchCase[] = [];
  for (const [i, c] of req.cases.entries()) {
    const built = await buildDraft(req, c, fetchDocument);
    // An Excel case's key is its row ("R12"), which its draft number carries (BLK-04b); a
    // pushed case has no row, so its place in the request stands in.
    const excelRow = source.kind === "api" ? null : /^R(\d+)$/.exec(trim(c.reference));
    cases.push({
      id: newId("bc"),
      reference: trim(c.reference),
      row: excelRow ? Number(excelRow[1]) : i + 1,
      draft: built.draft,
      skipped: [],
      noContactDeclared: [],
      unknownBar: built.unknownBar,
      fetchFailed: built.fetchFailed,
      unknownService: built.unknownService,
      unstated: built.unstated,
      docText: built.docText,
      signedWith: null,
      receiptNumber: null,
    });
  }
  return {
    id: newId("batch"),
    source,
    client: trim(req.complainant.name),
    createdAt: now,
    updatedAt: now,
    cases,
    payments: [],
    signings: [],
    clubbedInto: null,
    clubbedFrom: [],
    // A push arrives unseen; an upload is opened by the person who made it.
    openedAt: source.kind === "api" ? null : now,
  };
}
