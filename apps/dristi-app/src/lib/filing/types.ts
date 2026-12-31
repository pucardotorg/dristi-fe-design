/**
 * E-filing draft model — the shape every filing screen reads and writes.
 *
 * Cheque bounce, S-138 NI Act. Values are plain strings so a draft round-trips through
 * IndexedDB unchanged; dates are ISO `yyyy-mm-dd` (or "" when unset) and are formatted at
 * the edge (see format.ts). Terminology follows docs/product/terminology.md; nothing here
 * is a persona.
 *
 * Engineering note: this is the client-side draft contract. The repository in
 * `./data/` persists it locally today; a backend replaces that layer, not this shape.
 */

import type { BackendRole } from "@/lib/auth/types";

export type YesNo = "yes" | "no";
export type ISODate = string; // "yyyy-mm-dd" | ""

/** Screens of the flow, in walking order (see steps.ts for titles/routes). */
export type StepId =
  | "upload"
  | "complainant"
  | "advocate"
  | "accused"
  | "cheque"
  | "demand-notice"
  | "jurisdiction"
  | "adr-prayer"
  | "witnesses"
  | "documents"
  | "affidavit"
  | "preview"
  | "sign"
  | "pay-fees";

export type Address = {
  line1: string;
  city: string;
  pin: string;
  district: string;
  state: string;
};

export type Contact = { mobile: string; email: string };

/** An address plus the jurisdiction facts the court needs to serve process. */
export type AddressBlock = {
  addr: Address;
  police: string;
};

/* ────────────────────────────────────── Files ───────────────────────────────────── */

/** A file the person uploaded; the bytes live in the file store under `id`. */
export type StoredFileRef = {
  id: string;
  name: string;
  /** Bytes. */
  size: number;
  /** MIME type as reported by the browser ("image/jpeg", "application/pdf"). */
  type: string;
  /** Upper-case extension for chips ("JPG", "PDF"). */
  ext: string;
};

/** Pixel box on the source page (page 1 for PDFs), origin top-left. */
export type ExtractBox = { x0: number; y0: number; x1: number; y1: number };

export type ExtractedField = {
  value: string;
  /** 0–100. */
  confidence: number;
  box?: ExtractBox;
};

/**
 * What reading a document produced — the parsed fields, not the raw text. Only bulk
 * filing reads documents now (on the server); scrutiny shows what it found.
 */
export type DocExtract = {
  engine: "pdf-text" | "tesseract";
  /** Mean word confidence, 0–100 (100 for a PDF text layer). */
  confidence: number;
  page: { width: number; height: number };
  fields: Record<string, ExtractedField>;
  extractedAt: string;
};

/* ───────────────────────── Intake (Case documents upload) ───────────────────────── */

/** What a slot expects — drives which parser reads the upload and where values land. */
export type IntakeDocType =
  | "cheque-front"
  | "return-memo"
  | "demand-notice"
  | "dispatch-proof"
  | "delivery-proof"
  | "notice-reply"
  | "id-proof"
  | "poa"
  /** The complainant's PoA holder's own identity proof (`DCM-10`). */
  | "poa-holder-id-proof"
  | "vakalatnama"
  | "other"
  | "supporting"
  /** PSS Act: the mandate the accused signed (`DCM-P1`). */
  | "debit-mandate"
  /** PSS Act: the loan account statement (`DCM-P4`). */
  | "loan-statement"
  /** PSS Act: the loan agreement or sanction letter (`DCM-P5`). */
  | "loan-agreement"
  /** PSS Act: what lets a person file for an institution complainant (`DCM-P3`). */
  | "representative-authority";

/** A file kept in this browser and also saved to the backend case as a case document. */
export type SyncedFile = {
  file: StoredFileRef | null;
  /** The file's id on the backend case, once it is saved there. */
  caseDocumentId?: string;
  /** Being saved to the backend case. */
  syncing?: boolean;
  /** Saving to the backend case failed; the file is still in this browser. */
  syncError?: string;
  /** The participant the saved document is linked to on the case, once it is. */
  linkedParticipantId?: string;
  /** The demand notice's evidence row a saved notice paper is linked to, once it is. */
  linkedEvidenceId?: string;
  /**
   * A correction round only: this file replaced the document scrutiny flagged. Names the
   * flagged document (the flag points at it, however many times it is replaced since) and the
   * local file already sent for it, so reopening the screen neither loses the flag nor sends
   * the same file again. `fileId` is absent after undo of a committed replacement: the
   * association is kept so the slot is still findable, but no file has been chosen yet.
   */
  correctionReplacement?: { flaggedDocumentId: string; fileId?: string };
};

export type IntakeSlot = SyncedFile & {
  key: string;
  docType: IntakeDocType;
  label: string;
  desc?: string;
  /** Required for filing; optional slots render the "Optional" chip. */
  required: boolean;
  /**
   * Bulk filing: what reading the document found. `poor`: too poor to trust — set by bulk
   * filing's reading, and by the browser's readability check (`readability.ts`) on a file
   * added to a single filing. An advisory only.
   */
  extract?: DocExtract;
  poor?: boolean;
};

export type IntakeGroup = { n: number; slots: IntakeSlot[] };

export type Intake = {
  /** One group per cheque: the cheque and its return memo (`DCM-1`, `DCM-2`). */
  cheques: IntakeGroup[];
  /**
   * One group per demand notice: the notice, its dispatch and delivery proofs and any
   * reply (`DCM-3`…`DCM-6`). Counted apart from the cheques — one notice often covers
   * several cheques.
   */
  notices: IntakeGroup[];
  parties: IntakeGroup[];
  supporting: IntakeSlot[];
};

/* ───────────────────────────────── Complainant ──────────────────────────────────── */

export type ComplainantType = "individual" | "institution";

/**
 * Where a complainant, an accused or a witness is saved on the backend case. An
 * institution accused is saved once per person summoned for it (S-141), so a party can
 * hold several.
 */
export type SavedParty = {
  /** The backend participants, in the order of the bodies they were saved from. */
  caseParticipantIds?: string[];
  /** Each saved body as JSON — unchanged parties are not sent again. */
  savedBodies?: string[];
  /**
   * The institution an accused company is on the case: each further person summoned for
   * it is added to this one rather than to a new institution.
   */
  institutionId?: string;
  /** Saving to the backend case failed; the details are still in this browser. */
  syncError?: string;
};

/** Where a complainant's PoA holder is saved on the backend case. */
export type SavedPoaHolder = {
  participantId: string;
  mandateIds: string[];
  /** The complainant participant the mandate was granted for. */
  forParticipantId: string;
  /** The saved body as JSON — an unchanged holder is not sent again. */
  body: string;
};

export type PoaHolder = {
  mobile: string;
  name: string;
  age: string;
  res: Address;
  permSame: YesNo;
  perm: Address;
};

/** Optional demographic fields — asked for the complainant and the legal representative. */
export type Gender = "male" | "female" | "other" | "";
export type DifferentlyAbled = YesNo | "";

export type Representative = {
  mobile: string;
  name: string;
  age: string;
  /** "Managing Director", "Partner" — the capacity they answer for the entity in. */
  designation: string;
  email: string;
  addr: Address;
  /**
   * The police station `addr` falls under. Asked only of a person summoned for an accused
   * entity, whose address the summons is served at; absent on older drafts.
   */
  police?: string;
  /** Optional. */
  gender: Gender;
  /** Optional. */
  differentlyAbled: DifferentlyAbled;
};

/** A complainant's oath, recorded through the camera in the signing step (`OTH-1`). */
export type OathVideo = {
  file: StoredFileRef;
  /** Seconds, read from the file's own metadata; null when it could not be read. */
  durationSeconds: number | null;
};

export type Complainant = SavedParty & {
  id: string;
  pip: YesNo;
  type: ComplainantType;
  mobile: string;
  /** Matched against the ON Court register — the sandbox stand-in for a real lookup. */
  verified: boolean;
  /** The verified number had a saved record, and it filled this screen in. */
  fetched: boolean;
  name: string;
  age: string;
  /** Optional. */
  gender: Gender;
  /** Optional. */
  differentlyAbled: DifferentlyAbled;
  email: string;
  res: Address;
  permSame: YesNo;
  perm: Address;
  poa: YesNo;
  poaHolder: PoaHolder;
  savedPoaHolder?: SavedPoaHolder;
  /** Saving the PoA holder to the backend case failed, or is waiting on a field. */
  poaSyncError?: string;
  entType: string;
  entName: string;
  /**
   * The institution's CIN or PAN, stored upper-case — used to identify cases belonging
   * to the same complainant. Mandatory but skippable (handover `LIT-18a`): leaving the
   * step without one needs the filer's declaration that they understand the consequence.
   */
  entCinPan: string;
  /**
   * When the filer declared they are skipping the CIN or PAN and understand the case will
   * not be linked to the complainant's other cases (`LIT-18a`). `null` = no declaration.
   */
  entCinPanSkippedAt: string | null;
  entPhone: string;
  entEmail: string;
  entAddr: Address;
  rep: Representative;
  /** Party-in-person affidavit body (HTML from the rich text editor). */
  affidavit: string;
};

/* ─────────────────────────────────── Advocate ───────────────────────────────────── */

/** Where an advocate is saved on the backend case: one representation per client. */
export type SavedAdvocate = {
  /** The advocate the representations below are for. */
  savedAdvocateId?: string;
  /** Representation ids, by the complainant participant each one acts for. */
  representations?: Record<string, string>;
  /** Saving to the backend case failed; the details are still in this browser. */
  syncError?: string;
};

export type Advocate = SavedAdvocate & {
  id: string;
  /** Indices into `draft.complainants` this advocate appears for. */
  forComplainants: number[];
  barNumber: string;
  name: string;
  /** Their id on the backend, from the advocate search; without it they cannot be saved. */
  advocateId?: string;
};

/* ─────────────────────────────────── Accused ────────────────────────────────────── */

/**
 * What the accused is, not what kind of entity they are — those are two questions, and
 * folding them into one list meant an institution had to pick its legal form before the
 * form knew it was dealing with an institution at all.
 */
export type AccusedType = "individual" | "institution";

export type Accused = SavedParty & {
  id: string;
  type: AccusedType;
  name: string;
  /** Legal form of the entity — asked only when `type` is "institution". */
  entType: string;
  contacts: Contact[];
  addresses: AddressBlock[];
  /**
   * Who is summoned for the entity. Under S-141 every person in charge of the company's
   * business at the time of the offence is proceeded against alongside it, so an
   * institution can carry several.
   */
  reps: Representative[];
  jurisdiction: YesNo;
  /**
   * When the filer declared they have no knowledge of this accused's phone or email and
   * cannot locate them with reasonable effort. `null` = no declaration. Counts only while
   * the accused has no contact (`accusedContactUnknownDeclared`).
   */
  contactUnknownDeclaredAt: string | null;
};

/* ───────────────────────────── Cheque & return memo ─────────────────────────────── */

export type ChequeField =
  | "dateOnCheque"
  | "amount"
  | "chequeNumber"
  | "ifsc"
  | "bankName"
  | "bankBranch"
  | "accountNumber"
  | "presentDate"
  | "returnDate"
  | "returnReason";

export type ChequeDetails = {
  id: string;
  dateOnCheque: ISODate;
  amount: string;
  chequeNumber: string;
  sameAsPrev: YesNo;
  ifsc: string;
  bankName: string;
  bankBranch: string;
  /**
   * The drawer's account the cheque is drawn on (`CHQ-7a`), 9 to 18 digits. Required by
   * the form, as the bulk-upload spec requires it; the backend schema still accepts none.
   */
  accountNumber: string;
  presentDate: ISODate;
  returnDate: ISODate;
  returnReason: string;
  ifscFetched: boolean;
  /** This cheque's CHEQUE evidence row on the backend case, once it has been saved there. */
  chequeEvidenceId?: string;
  /** The matching RETURN_MEMO evidence row on the backend case, once it has been saved there. */
  returnMemoEvidenceId?: string;
};

/* ─────────────────────── Mandate & failed debit (PSS Act) ──────────────────────── */

/**
 * The debit mandate a PSS Act complaint rests on (`MND-1`…`MND-10`): asked once for the
 * case, whatever the number of failed debits. It takes the place of the cheque leaf, and
 * the accused's bank sits here rather than on each debit.
 */
export type Mandate = {
  /** One of `MANDATE_TYPES`, or "" until chosen. */
  type: string;
  /** Optional: a paper standing instruction has no UMRN. */
  umrn: string;
  date: ISODate;
  /** Optional; groups cases on the same loan. */
  loanNumber: string;
  ifsc: string;
  bankName: string;
  bankBranch: string;
  ifscFetched: boolean;
  accountNumber: string;
  /** Whether the mandate itself is filed with the complaint; unanswered until chosen. */
  filed: YesNo | "";
  /** Why not, when `filed` is "no" — read at scrutiny. */
  notFiledReason: string;
};

export type MandateField = Exclude<keyof Mandate, "ifscFetched" | "filed">;

/** One debit the bank returned unpaid (`DBT-1`…`DBT-6`). Repeats per failed debit. */
export type FailedDebit = {
  id: string;
  /** Can be an accumulated overdue, not one instalment. */
  amount: string;
  presentDate: ISODate;
  dishonourDate: ISODate;
  /** When the bank told the complainant: the 30 days for the demand notice count from here. */
  informedDate: ISODate;
  /** One of `DEBIT_RETURN_REASONS`, or "" until chosen. */
  returnReason: string;
  /** Optional; kept for a future lookup of the transaction with NPCI. */
  transactionNumber: string;
};

export type FailedDebitField = Exclude<keyof FailedDebit, "id">;

/* ───────────────────────────── Demand notice & debt ─────────────────────────────── */

export type NoticeField =
  "natureDebt" | "natureDebtOther" | "dispatchDate" | "tracking" | "modeService" | "deliveryDate";

export type DemandNotice = {
  id: string;
  natureDebt: string;
  /**
   * What the liability is, when the nature of debt is "other" (`LDN-1a`). Kept in this
   * browser only until the backend's demand-notice schema has a field for it.
   */
  natureDebtOther: string;
  dispatchDate: ISODate;
  modeService: string;
  tracking: string;
  delivered: YesNo;
  deliveryDate: ISODate;
  replied: YesNo;
  returnDate: ISODate;
  nonDeliveryReason: string;
  paymentStatus: "" | "none" | "part";
  partAmount: string;
  /** This notice's LEGAL_DEMAND_NOTICE evidence row on the backend case, once saved there. */
  noticeEvidenceId?: string;
};

/* ─────────────────────────── Jurisdiction & limitation ──────────────────────────── */

export type OtherCase = { court: string; caseNumber: string };

export type Jurisdiction = {
  deposited: YesNo;
  ifsc: string;
  payeeBankName: string;
  payeeBankBranch: string;
  payeeFetched: boolean;
  payeePolice: string;
  drawerPolice: string;
  otherPending: YesNo;
  otherCases: OtherCase[];
  causeDate: ISODate;
  filingDate: ISODate;
  condonationReason: string;
};

/* ───────────────────────────── ADR, other details, prayer ───────────────────────── */

export type AdrPrayer = {
  adr: "yes" | "no" | "maybe";
  otherDetails: string;
  /** The additional-details format the text was started from (`details-formats.ts`). */
  detailsFormat?: string;
  interimRelief: string;
  finalRelief: string;
};

/* ─────────────────────────────────── Witnesses ──────────────────────────────────── */

export type Witness = SavedParty & {
  id: string;
  fullName: string;
  designation: string;
  age: string;
  prove: string;
  contacts: Contact[];
  addresses: AddressBlock[];
};

/* ────────────────────────────── List of documents ───────────────────────────────── */

/**
 * A row on the list of documents. A row that mirrors an intake slot shows that slot's
 * file and the slot is what is saved to the case; only a custom row saves its own.
 */
export type CaseDocument = SyncedFile & {
  id: string;
  name: string;
  required: boolean;
  /** Readability check on the upload (image resolution / PDF text layer). */
  quality: "good" | "bad" | null;
  digital: boolean;
  /** Mirrors an intake slot (by key) — replacing it there updates here. */
  intakeKey?: string;
  custom?: boolean;
};

export type DocumentGroup = { id: string; title: string; docs: CaseDocument[] };

/* ───────────────────────────────────── Sign ─────────────────────────────────────── */

/** Who has to sign — derived from the parties on the draft (see selectors). */
export type Signatory = {
  id: string;
  name: string;
  role: string;
  status: "pending" | "signed";
  /** What made the signature, once there is one — Aadhaar OTP, a DSC, or paper. */
  signedWith?: SignInstrument;
  you?: boolean;
  /**
   * Whether the oath is in. Only a complainant's slot carries one (`OTH-3`) — taken by
   * the complainant, their PoA holder or an Institution's representative; absent on an
   * advocate's slot, and everywhere while the oath is switched off.
   */
  oathTaken?: boolean;
};

/**
 * One person who verifies, by OTP on their own number, that they signed a copy being
 * uploaded — the point being that the litigant themselves has reach into their own case
 * file, not only whoever is at the keyboard.
 *
 * Only people who have to sign appear: a complainant acting through a PoA holder signs
 * through the holder, so the holder is listed and the complainant is not (owner,
 * 2026-08-19). Advocates cannot appear — the Advocate section collects no phone.
 */
export type PhoneConfirmer = {
  id: string;
  /** The person who receives the code. */
  name: string;
  /** The capacity they answer in — "Complainant 1 · Individual", "PoA holder for …". */
  role: string;
  mobile: string;
  /** Who they sign for, when it is not themselves: a PoA holder, or an institution's representative. */
  actsFor?: { capacity: "poa" | "representative"; name: string };
};

/**
 * One party's confirmation that they signed the copy being uploaded, authenticated by an
 * OTP to their own number. The OTP proves control of the handset; the declaration the
 * person answers is what makes it an attestation, so the two are shown together.
 *
 * Only the upload path collects these. Links were considered and dropped: the friction is
 * the point on a path we do not want to encourage (owner, 2026-08-19).
 */
export type PhoneConfirmation = {
  /**
   * The last four digits that were confirmed. Editing the party's number after the fact
   * voids the record rather than silently carrying it to a different handset.
   */
  mobileTail: string;
  /** When it was confirmed — IST in the live service. */
  at: string;
};

/**
 * One accused's upfront choice. Every field is optional because the stored record is
 * an override of the defaults, not a snapshot of them.
 */
export type AccusedProcessChoice = {
  /** Rounds prepaid, by `PROCESS_OPTIONS` key. */
  rounds?: Record<string, number>;
  /** Rounds of e-post prepaid — 1 … summons rounds (`PAY-15`). */
  delivery?: number;
  /** Address indices of *this* accused that summons is served at; at least one. */
  addresses?: number[];
};

/**
 * What one signature was made with. Aadhaar OTP and a DSC are both *digital* — the
 * difference is the instrument in the signer's own hands, which is theirs to pick and
 * need not match anyone else's. `paper` is a signature on the uploaded copy. `otp` is a
 * mobile OTP signature, offered only for bulk filing (`lib/bulk`); whether it is coming
 * to the product is Bulk Filing PRD §8 Q9, still open.
 */
export type SignInstrument = "aadhaar" | "dsc" | "paper" | "otp";

/** What stopped e-signing, as the person turning to paper says it (`PAPER_FALLBACK_REASONS`). */
export type PaperFallbackReason =
  "otp-not-received" | "dsc-not-working" | "party-cannot-esign" | "server-not-responding" | "other";

/**
 * The confirmation taken before anyone is allowed onto the paper path: that they could
 * not e-sign, and what stopped them. Paper is the discouraged route (owner, 2026-10-06),
 * so it is reached by saying so, not by picking it from a menu of equals.
 */
export type PaperFallback = {
  reason: PaperFallbackReason;
  /** What went wrong, in the person's words: asked for "other", which the backend requires. */
  note?: string;
  /** ISO timestamp of the confirmation. */
  at: string;
};

/** One signature, as the record will have to state it later. */
export type SignatureRecord = {
  /** ISO timestamp — IST in the live service. */
  at: string;
  with: SignInstrument;
};

/** One Aadhaar e-sign attempt, as the backend named it when it opened. */
export type EsignAttempt = {
  transactionId: string;
  startedAt: string;
  /**
   * When the backend lets the attempt go, if it said. Until then it refuses a new attempt
   * for the same signer (backend, 2026-12-11).
   */
  expiresAt?: string;
};

export type SignState = {
  /**
   * How this complaint is signed, at the level of the filing: every party signs in the
   * system ("digital"), or the complaint is printed, signed by hand and brought back as
   * one file ("upload"). It is *not* a personal choice — it decides what the court's
   * system asks of every other party — so it is presumed "digital" and changed
   * deliberately, never left unset (owner, 2026-09-23).
   */
  mode: "digital" | "upload";
  /**
   * When the signature requests went out: the moment this stopped being a private draft
   * and became work in other people's queues. `null` means nobody has been asked yet,
   * and nothing has left the building.
   */
  requestedAt: string | null;
  /**
   * Signatory id → when their link was last sent. Kept per party because a reminder is
   * about one of them, and because "asked at 14:02" is a fact the row has to state.
   */
  notified: Record<string, string>;
  /** Signatory id → their signature. Signatories themselves are derived, not stored. */
  signed: Record<string, SignatureRecord>;
  /** The signed copy, when signing by upload. */
  signedCopy: StoredFileRef | null;
  /**
   * Why this filing is on paper, confirmed by the filer before the upload opened. Kept
   * while the mode is "upload" and cleared when it goes back to digital; `null` on a
   * paper draft means the confirmation has not been taken yet, so the window asks first.
   */
  paperFallback: PaperFallback | null;
  /**
   * The Aadhaar e-sign attempt this browser last sent to C-DAC, until its outcome has been
   * shown here. C-DAC opens in this tab, so a person who comes back without finishing (the
   * browser's Back, a closed page) returns to a Sign step that would otherwise not know an
   * attempt is open on the backend. Absent on drafts from before it existed.
   */
  esignAttempt?: EsignAttempt | null;
  /**
   * Signatory id → phone confirmation, for the upload path only. Every complainant row
   * has to be confirmed before an uploaded copy can be submitted.
   */
  confirmed: Record<string, PhoneConfirmation>;
  deliveryChannel: string;
  /**
   * The upfront process choice, per accused (`sign.process[accusedId]`) — handover
   * §19.3. Only what the filer has explicitly changed is stored; anything absent
   * follows the defaults, which is what lets the notice round track the Delay
   * Condonation section instead of freezing at draft creation (`PAY-11`). Resolve it
   * with `processPlan()` rather than reading it raw.
   */
  process: Record<string, AccusedProcessChoice>;
  /**
   * Complainant signatory id (`sig-c-…`) → their oath (`OTH-3`). Recorded during
   * signing: after the e-signature, or with the phone confirmation in upload mode. An
   * edit before filing takes it with the signatures; a correction round after a
   * send-back keeps it unless scrutiny flagged it (`OTH-5`, `carryOverOaths`).
   */
  oaths: Record<string, OathRecord>;
  paid: boolean;
  paidAt: string | null;
  /** Rupees actually taken — the court fees plus every prepaid process round. */
  paidAmount: number | null;
  paymentRef: string | null;
  caseFileNumber: string | null;
  /**
   * The backend signing round (`SigningPackage.signingRound`) this signing state belongs
   * to, once this browser has taken a package as current. A read in a later round (after a
   * correction) then knows the marks and choices here are earlier ones (`clearEarlierRound`).
   * Absent before then, and on drafts from before it existed.
   */
  signingRound?: number;
  /**
   * A payment the gateway took but has not confirmed yet. While it is set, Pay stays
   * closed so the fee cannot be taken twice; it clears when the gateway answers, paid or
   * failed. Draft rule, not from a PRD: see `docs/product/open-questions.md`.
   */
  paymentPending?: PendingPayment | null;
  /**
   * A payment the gateway confirmed while the case has not reached the court yet (the
   * backend could not file it). The money is in, so Pay stays closed; the filer can only
   * check again. Cleared once the case is filed. Draft rule: see
   * `docs/product/open-questions.md`.
   */
  paidNotFiled?: PendingPayment | null;
};

/**
 * One payment attempt awaiting an answer: the gateway's (`paymentPending`), or the
 * court's once paid (`paidNotFiled`). Times are ISO strings.
 */
export type PendingPayment = {
  ref: string;
  amount: number;
  at: string;
  /** When the filer last asked; null until they do. */
  checkedAt: string | null;
};

/**
 * One complainant's oath. `video` is null only for the sandbox shortcut that marks the
 * other parties as done — there is no recording behind it, and the rail says so.
 * `by` is the person who recorded it, by name, as it stood when they did.
 */
export type OathRecord = {
  at: string;
  video: OathVideo | null;
  by?: string;
};

/* ─────────────────────────────────── Draft ──────────────────────────────────────── */

/** Standing notices the user has closed; each is remembered on the draft. */
export type DismissedNotices = {
  advocateInfo: boolean;
  accusedAddress: boolean;
};

export type FilingDraft = {
  version: 7;
  id: string;
  /**
   * The backend case this draft saves to — the same value as `id`, since the backend
   * keeps the draft session's id for the case. Absent on drafts that live only in this
   * browser: batch drafts, and drafts made before the backend was wired.
   */
  caseId?: string;
  /**
   * Which complaint this is. A `pss25` draft fills `mandate` and `debits` where a
   * Section 138 draft fills `cheques`; the other screens are shared.
   */
  caseType: "s138" | "pss25";
  status: "draft" | "filed";
  /**
   * @deprecated Read and write progress with `useDraftProgress` (`lib/filing/draft-progress.ts`).
   * Only the starting point for a draft this browser has saved no progress for (a sample,
   * a bulk case, an older save): saved progress always wins.
   *
   * Where the person last was — "Continue draft" resumes here.
   */
  lastStep: StepId;
  /**
   * @deprecated Read and write progress with `useDraftProgress` (`lib/filing/draft-progress.ts`).
   * Only the starting point for a draft this browser has saved no progress for.
   *
   * Every section the person has opened. A section counts towards progress, and earns
   * its tick in the rail, only once it has been opened: some sections are complete before
   * anyone touches them (the prayer is pre-written, witnesses are optional), and a blank
   * draft must not read as part-done.
   *
   * Absent on drafts written before this was recorded — the samples and older saves —
   * which are read as every section up to `lastStep` opened.
   */
  visited?: StepId[];
  intake: Intake;
  complainants: Complainant[];
  advocates: Advocate[];
  accused: Accused[];
  cheques: ChequeDetails[];
  /** PSS Act only: the mandate, asked once for the case. */
  mandate: Mandate;
  /** PSS Act only: each debit the bank returned unpaid. */
  debits: FailedDebit[];
  notices: DemandNotice[];
  jurisdiction: Jurisdiction;
  adr: AdrPrayer;
  witnesses: Witness[];
  /**
   * The affidavit as the filer edited it (HTML). Empty means it is still the standard
   * text, which is composed from the case — see `affidavitBody` — *unless*
   * `affidavitProvided` is set, when empty means the filer cleared it.
   */
  affidavit: string;
  /**
   * Whether the filer has given the affidavit its own value on the case (saved at least
   * once as something other than the standard text) — including clearing it to empty. This
   * tells a cleared affidavit (show it empty) from one never filled in (show the standard
   * text), which otherwise look alike (both empty). Absent on older drafts: not provided.
   */
  affidavitProvided?: boolean;
  documents: DocumentGroup[];
  sign: SignState;
  /**
   * @deprecated Read and write progress with `useDraftProgress` (`lib/filing/draft-progress.ts`).
   * Only the starting point for a draft this browser has saved no progress for.
   */
  dismissed: DismissedNotices;
  createdAt: string;
  updatedAt: string;
  filedAt: string | null;
  /**
   * Set on a filing scrutiny returned. Once the corrections are made, the complaint goes
   * back through the same Sign step as at e-filing (handover `SIG-07`) and is sent back
   * to scrutiny from there instead of paying again. `resubmittedAt` is when it went.
   * `signingFrom` is when this round's signing opened: an oath recorded before it
   * carried over from an earlier round (`OTH-5`, `SCR-14`).
   */
  scrutinyReturn?: { resubmittedAt: string | null; signingFrom?: string };
  /**
   * A correction's working copy only: which version of `hydrateCorrectionDraft` built it. A
   * draft built by an older one lacks something the screen now reads (the parties on their own,
   * the case's documents on their slots, the witnesses), so it is rebuilt from the case.
   */
  correctionHydration?: number;
  /**
   * A correction's working copy only: which send-back round this draft was built for. A draft
   * built for an earlier round is rebuilt so each round starts from fresh backend values and
   * cleared replacement state.
   */
  correctionRound?: number | null;
  /**
   * A correction's working copy only: the value each flagged field had when the screen first
   * saw its flag, by flag id (flags are per round, so a later round starts from its own
   * values). A field counts as corrected once it differs from this, and the draft holds the
   * corrected value from then on — so it cannot be read back from the draft after a reload.
   */
  correctionBaseline?: Record<string, string>;
};

/* ──────────────────────────── Signing package (backend) ─────────────────────────── */

/**
 * One person who signs the complaint, as the backend's signing package lists them
 * (`POST /cases/{id}/complaint-pdf`). Today that is each complainant and PoA holder.
 */
export type PackageSignatory = {
  caseParticipantId: string;
  name: string;
  /** "Complainant 1", "PoA holder for Complainant 2". */
  label: string;
  hasSigned: boolean;
  /**
   * The signed-in person signs as this participant. Only when the backend says so; until
   * it does, the app works it out from the draft (`mySignatories`).
   */
  isMe?: boolean;
  /**
   * Signing on paper: this signatory has confirmed the uploaded copy with the code sent to
   * their own phone. Absent, or `null`, when the case is signed digitally.
   */
  confirmed?: boolean | null;
};

/** Where one signatory's signature goes, as the backend computed it. */
export type PackagePlaceholder = {
  caseParticipantId: string;
  /** 1-based page number. */
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  signerName: string;
  reason: string;
};

/**
 * The frozen copy of the complaint that every signatory signs, one signature on top of
 * the last. `currentFileId` is what the next signer signs.
 */
export type SigningPackage = {
  caseId: string;
  signingRound: number;
  status: string;
  complaintFileId: string;
  signingFileId: string;
  currentFileId: string;
  pageCount: number;
  affidavitPage: number;
  signatories: PackageSignatory[];
  placeholders: PackagePlaceholder[];
  /** How every party signs this round: digitally, or on paper. Absent means digitally. */
  signingOption?: "DIGITAL" | "PHYSICAL";
  /** The copy signed on paper, once one is uploaded; `null` (or absent) until then. */
  paperUpload?: { uploadedAt: string } | null;
};

/* ──────────────────────────────── The cases list ────────────────────────────────── */

/** Where a backend case is in e-filing, in the backend's own words (`CaseStatus`). */
export type CaseStatus =
  | "DRAFT_IN_PROGRESS"
  | "PENDING_SIGN"
  | "PENDING_PAYMENT"
  | "UNDER_SCRUTINY"
  | "PENDING_CORRECTION"
  | "PENDING_REGISTRATION"
  | "REGISTERED";

/**
 * One of the signed-in person's cases, as the cases list shows it: enough for a row
 * without reading the whole case.
 */
export type CaseSummary = {
  id: string;
  caseType: FilingDraft["caseType"];
  status: CaseStatus;
  /** "First complainant vs first accused"; `null` until both are on the case. */
  partyTitle: string | null;
  /** YYYY-MM-DD; `null` until the jurisdiction and limitation step is saved. */
  causeOfActionDate: string | null;
  createdAt: string;
  updatedAt: string;
  filedAt: string | null;
  /** The signed-in person's part on the case; `null` (or absent) when none applies. */
  myRole?: CaseRole | null;
  /**
   * Whether the signed-in person may change the filing and move it on (sign for the case,
   * pay, send it back to draft). A complainant or PoA holder matched by the mobile number
   * entered for them is on the filing side too; false when the backend says they only read.
   */
  filingSide?: boolean;
  /** Signatures made so far this round; `null` while the case is a draft. */
  signaturesDone?: number | null;
  /** Signatures the round needs; `null` while the case is a draft. */
  signaturesTotal?: number | null;
  /** Whether the case is waiting for the signed-in person's own signature. */
  mySignatureOwed?: boolean;
  /** Rupees still to pay on the filing bill while pending payment; `null` otherwise. */
  amountDue?: number | null;
  /** Assigned when the case is filed; `null` until then. */
  filingNumber?: string | null;
  /** Assigned at registration; `null` until then. */
  caseNumber?: string | null;
};

/** Someone's part on a case, as the cases list reports it: the first that applies. */
export type CaseRole = "FILER" | "ADVOCATE" | "POA_HOLDER" | "COMPLAINANT";

/** Whose cases a list holds: the ones you filed, or every one you are on the filing side of. */
export type CaseListScope = "mine" | "involved";

/* ─────────────────────────────────── Drop-downs ───────────────────────────────────── */

/** The filing form's drop-downs whose options the backend's configuration lists. */
export type DropDownName =
  | "entityType"
  | "returnReason"
  | "natureOfDebt"
  | "modeOfService"
  | "nonDeliveryReason"
  | "paymentStatus";

/** One option as the backend lists it: its code and the label to show. */
export type DropDownEntry = { code: string; label: string };

/** The drop-downs the backend lists, each in display order; one it does not list is absent. */
export type DropDownLists = Partial<Record<DropDownName, DropDownEntry[]>>;

/** Per-state switches for the filing form, from the backend's public configuration. */
export type FilingSettings = {
  /**
   * Ask, per uploaded document, whether it is natively digital (born digital, not a scan),
   * and show that column in the complaint's list of documents.
   */
  nativelyDigital: boolean;
  /**
   * Each signer of a paper-signed complaint confirms it by OTP (`SIG-05`). Off or absent,
   * uploading the signed copy signs the complaint: no codes, and the case goes on to payment.
   */
  paperSigningConfirmation?: boolean;
};

/* ────────────────────────────────── Bank branches ──────────────────────────────────── */

/** A bank branch found by its IFSC, to fill a cheque's or the payee's bank details. */
export type BankBranch = {
  ifsc: string;
  bank: string;
  branch: string;
  /** The branch's address, when the registry has one. */
  address: string | null;
};

/* ────────────────────────────────── Pincodes ───────────────────────────────────────── */

/** The district and state a pincode is in, to pre-fill an address. */
export type PinArea = { district: string; state: string };

/* ─────────────────────────────────── Profile────────────────────────────────────── */

/**
 * The signed-in person, as far as this flow needs to know. A stand-in for the product's
 * real session: the greeting, avatar, "you" among the signatories and the advocate
 * prefill read from it.
 */
export type UserProfile = {
  /** `null` when the account could not be read. */
  role: BackendRole | null;
  name: string;
  mobile: string;
  email: string;
  barNumber: string;
};
