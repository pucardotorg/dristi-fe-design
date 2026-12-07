/**
 * Bulk Filing API, v1 — what a litigation system sends to put many S-138 complaints into
 * DRISTI in one call (`POST /api/bulk/v1/batches`). The Excel upload is parsed into the
 * same shape, so both ways in meet one intake and one set of checks.
 *
 * The shape follows the case tree in the Bulk Filing PRD §3.3: what is the same for every
 * case (the complainant, their representative, the advocate) is sent once; each case
 * carries only its accused, cheques and notices. Field IDs in the comments are the e-filing
 * handover's.
 *
 * Deliberately absent, because DRISTI derives them and never accepts them from a filer
 * (PRD §3.5): cause of action, filing date, delay, synopsis and fees. A payload that sends
 * them has them ignored.
 *
 * List values are DRISTI's own option values (`lib/filing/options.ts`). A value that is not
 * in the list is kept as sent and held at scrutiny, never guessed.
 */

import type { CourtId } from "@/lib/court/profiles";

export type ApiAddress = {
  line1: string;
  city: string;
  /** 6 digits. District and state are looked up from it. */
  pin: string;
  /** `ACC-13` — optional, per address. */
  policeStation?: string;
};

export type ApiRepresentative = {
  name: string;
  designation?: string;
  age?: string;
  mobile?: string;
  email?: string;
  address?: ApiAddress;
};

/** Sent once per batch. */
export type ApiComplainant = {
  /** `LIT-2`. Bulk filers are institutions; individuals are accepted too. */
  type: "institution" | "individual";
  /** `LIT-17`, an `ENTITY_TYPES` value. */
  institutionType?: string;
  /** `LIT-18`. */
  name: string;
  /** `LIT-18a` — CIN or PAN. */
  cinPan?: string;
  phone?: string;
  email?: string;
  /** `LIT-21` for an institution, `LIT-7` for an individual. */
  address: ApiAddress;
  /** `LIT-5`, individuals. */
  age?: string;
  /** `LIT-5a`, individuals: male, female, other. */
  gender?: string;
  /** `LIT-22…26` — the authorised representative who signs for the institution. */
  representative?: ApiRepresentative;
};

export type ApiAdvocate = {
  /** `ADV-3`. The name (`ADV-4`) comes from the Bar Council lookup, never from the sender. */
  barNumber: string;
};

export type ApiAccused = {
  /** `ACC-1`. */
  type: "individual" | "institution";
  /** `ACC-2` or `ACC-5`. */
  name: string;
  /** `ACC-4`, an `ACCUSED_ENTITY_TYPES` value. */
  institutionType?: string;
  /**
   * `ACC-3`. Accepted for compatibility and not kept: the filing has no age for an accused
   * (owner, 2026-08-19).
   */
  age?: string;
  /** `ACC-6`. */
  mobile?: string;
  /** `ACC-7`. */
  email?: string;
  /** `ACC-8…12`, at least one. */
  addresses: ApiAddress[];
  /** `ACC-14…17` — persons responsible under S-141, institutions only. */
  personsResponsible?: ApiRepresentative[];
  /**
   * `ACC-24` — whether the accused resides within the court's jurisdiction. When absent,
   * it is read from the addresses: yes when any address's pincode is in the court's district.
   */
  withinJurisdiction?: boolean;
};

export type ApiCheque = {
  /** `CHQ-3`, 6 digits. */
  number: string;
  /** `CHQ-1`, yyyy-mm-dd. */
  date: string;
  /** `CHQ-2`, rupees. */
  amount: string;
  /** `CHQ-5`. Bank name and branch (`CHQ-6`, `CHQ-7`) are looked up from it. */
  ifsc: string;
  /** `CHQ-6`, kept only when the IFSC is not in the bank register. */
  bankName?: string;
  /** `CHQ-7`, kept only when the IFSC is not in the bank register. */
  bankBranch?: string;
  /** `CHQ-7a`. */
  accountNumber?: string;
  /** `CHQ-8`. */
  presentedOn: string;
  /** `CHQ-9`. */
  returnedOn: string;
  /** `CHQ-10`, a `RETURN_REASONS` value. */
  returnReason: string;
};

export type ApiNotice = {
  /** `LDN-1`, a `NATURE_OF_DEBT` value. */
  natureOfDebt: string;
  /** `LDN-1a`: what the liability is, when `natureOfDebt` is "other". */
  natureOfDebtOther?: string;
  /** `LDN-2`. */
  dispatchedOn: string;
  /** `LDN-3`, a `MODE_OF_SERVICE` value. */
  mode: string;
  /** `LDN-4`. */
  trackingNumber?: string;
  /** `LDN-5`. `null` when the sender does not know yet — held at scrutiny. */
  delivered: boolean | null;
  /** `LDN-6`. */
  deliveredOn?: string;
  /** `LDN-7`. */
  returnedOn?: string;
  /** `LDN-8`, a `NON_DELIVERY_REASONS` value. */
  nonDeliveryReason?: string;
  /** `LDN-9`. `null` (or left out) when the sender does not say — held at scrutiny. */
  replied?: boolean | null;
  /** `LDN-10`, `LDN-11`. */
  payment: { status: "none" | "part"; amount?: string };
};

export type ApiJurisdiction = {
  /** `JUR-1`. `null` (or left out) when the sender does not say — held at scrutiny. */
  depositedInOwnAccount?: boolean | null;
  /** `JUR-2`, when deposited in own account. */
  complainantBranchIfsc?: string;
  /** `JUR-3`, kept only when the IFSC is not in the bank register. */
  complainantBankName?: string;
  /** `JUR-4`, kept only when the IFSC is not in the bank register. */
  complainantBankBranch?: string;
  /** `JUR-5`, when deposited in own account. */
  complainantBranchPoliceStation?: string;
  /** `JUR-6a`, when not. */
  drawerBranchPoliceStation?: string;
  /** `JUR-6b`. When absent, read from whether any other pending case is sent. */
  otherPending?: boolean | null;
  /** `JUR-7`, `JUR-8`. */
  otherPendingCases?: { court: string; caseNumber: string }[];
};

/**
 * A document the sender holds, fetched by DRISTI at intake. `code` is the PRD's document
 * ID; `index` (1-based) says which cheque or notice it belongs to where there are several.
 */
export type ApiDocument = {
  code: DocCode;
  index?: number;
  name: string;
  url: string;
  contentType?: string;
};

/** `WIT-1…7`. Name or designation, and an address. */
export type ApiWitness = {
  name?: string;
  designation?: string;
  age?: string;
  /** `WIT-3`: what the witness will prove. */
  prove?: string;
  mobile?: string;
  email?: string;
  address: ApiAddress;
};

export type ApiCase = {
  /** The sender's own reference (a loan account number). Unique within the batch. */
  reference: string;
  /**
   * Complainants after the batch's own (complainant 2 onwards), for a case brought by more
   * than one (PRD §3.3, complainant 1..n). Each needs their own ID card and vakalatnama.
   */
  complainants?: ApiComplainant[];
  accused: ApiAccused[];
  cheques: ApiCheque[];
  notices: ApiNotice[];
  jurisdiction: ApiJurisdiction;
  /** `JUR-12` — only used when DRISTI computes a delay. */
  condonationReason?: string;
  /** `WIT`, 0..n. */
  witnesses?: ApiWitness[];
  /** `PRY-1`: additional details for the court, as plain text. */
  otherDetails?: string;
  /** `PRY-2`, `PRY-3`, `PRY-4`: the full, finished text, plain; each line break a paragraph. Absent keeps the standard text. */
  interimRelief?: string;
  finalRelief?: string;
  affidavit?: string;
  documents?: ApiDocument[];
};

export type ApiBatchRequest = {
  source: {
    /** "Provakil", or "Excel upload". */
    system: string;
    /** The sender's id for this push, echoed back. */
    reference?: string;
    /** Who pressed send, as the sender knows them. */
    sentBy?: string;
  };
  complainant: ApiComplainant;
  advocates: ApiAdvocate[];
  /** `PRY-5`, the same choices as the filing's ADR question. */
  adr?: "yes" | "no" | "maybe";
  /**
   * `PRY-1` for the whole batch: an additional-details format (`lib/filing/details-formats.ts`)
   * whose text is generated for each case from that case's own details. A case that
   * brings its own `otherDetails` keeps them. `html` is the format with its variables
   * already named as e-filing fields; `court` is the court its values are worded for.
   */
  /**
   * The facts of the case (PRY-1) for cases without their own. `everyCase` gives it to rows
   * that bring their own text too, replacing it; `batchFor` gives it to just those rows,
   * by reference (the filer's choices on Facts of the case, case by case).
   */
  detailsFormat?: {
    id: string;
    html: string;
    court?: CourtId;
    everyCase?: boolean;
    batchFor?: string[];
  };
  /**
   * Facts of the case written for one case on Facts of the case, by reference: kept as
   * written (plain formatting only), in place of its own text or the batch's.
   */
  factsFor?: Record<string, string>;
  cases: ApiCase[];
};

export type ApiBatchResponse = {
  batchId: string;
  batchNumber: string;
  receivedAt: string;
  /** Where the filer reviews the batch in DRISTI. */
  url: string;
  cases: { reference: string; caseId: string; status: "draft" }[];
};

/** Rejected before any batch exists: the request is not a batch at all. */
export type ApiError = { error: string; details?: string[] };

/** The PRD's document IDs (Appendix B). */
export const DOC_CODES = [
  "DCM-1",
  "DCM-2",
  "DCM-3",
  "DCM-4",
  "DCM-5",
  "DCM-6",
  "DCM-7",
  "DCM-9",
  "DCM-11",
  "DCM-12",
] as const;

export type DocCode = (typeof DOC_CODES)[number];

/** What each code is, as the documents screen names it. */
export const DOC_CODE_LABEL: Record<DocCode, string> = {
  "DCM-1": "Cheque",
  "DCM-2": "Return memo",
  "DCM-3": "Demand notice",
  "DCM-4": "Proof of dispatch",
  "DCM-5": "Proof of delivery",
  "DCM-6": "Reply to notice",
  "DCM-7": "Proof of debt",
  "DCM-9": "ID card: complainant",
  "DCM-11": "Power of attorney",
  "DCM-12": "Vakalatnama",
};

/**
 * The intake slot each code fills on a draft (`lib/filing/blank.ts`). Per-cheque codes take
 * the cheque's number, per-notice codes the notice's, and per-complainant codes (ID card,
 * PoA, vakalatnama) the complainant's.
 */
export function slotKeyFor(code: DocCode, index = 1): string {
  switch (code) {
    case "DCM-1":
      return `c${index}f`;
    case "DCM-2":
      return `c${index}m`;
    case "DCM-3":
      return `n${index}dn`;
    case "DCM-4":
      return `n${index}dp`;
    case "DCM-5":
      return `n${index}ad`;
    case "DCM-6":
      return `n${index}rp`;
    case "DCM-7":
      return "sl";
    case "DCM-9":
      return `p${index}id`;
    case "DCM-11":
      return `p${index}poa`;
    case "DCM-12":
      return `p${index}vak`;
  }
}

/** The reverse of `slotKeyFor`, for naming a slot by its code on screen. */
export function codeForSlot(key: string): { code: DocCode; index: number } | null {
  const cheque = /^c(\d+)(f|m)/.exec(key);
  if (cheque) return { code: cheque[2] === "f" ? "DCM-1" : "DCM-2", index: Number(cheque[1]) };
  const notice = /^n(\d+)(dn|dp|ad|rp)/.exec(key);
  if (notice) {
    const map: Record<string, DocCode> = { dn: "DCM-3", dp: "DCM-4", ad: "DCM-5", rp: "DCM-6" };
    return { code: map[notice[2]], index: Number(notice[1]) };
  }
  if (key === "sl") return { code: "DCM-7", index: 1 };
  const party = /^p(\d+)(id|poa|vak)/.exec(key);
  if (party) {
    const code: DocCode = party[2] === "id" ? "DCM-9" : party[2] === "poa" ? "DCM-11" : "DCM-12";
    return { code, index: Number(party[1]) };
  }
  return null;
}
