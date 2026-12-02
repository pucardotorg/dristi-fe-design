"use client";

/**
 * SANDBOX DATA — a handful of drafts so the File a case queue has something to show.
 *
 * Drafts live in this browser's IndexedDB, so a fresh browser opens on an empty Drafts
 * tab and the two columns that matter there — File by and Completed — cannot be judged.
 * This seeds drafts once per browser, covering every state the File by column can be
 * in (no clock yet, comfortably in time, inside the two-day warning, due today, and a
 * closed window) and every state Pending signature and Pending payment can be in: sent
 * and nobody has signed, sent and only the filer's own signature is still needed, sent
 * and only someone else's is, and fully signed with the court fee still owed — plus one
 * with a second complainant and advocate, whose signatures (and the complainant's oath)
 * go out by link. Seeded
 * once per version (a marker in localStorage), so a draft the person discards stays
 * discarded. Nothing here has been sent to a real court.
 */

import { IS_SANDBOX } from "@/lib/data/source";

import {
  blankCheque,
  blankComplainant,
  buildDocumentGroups,
  createBlankDraft,
  syncIntakeCounts,
} from "./blank";
import { getCaseFilingRepository, getRepository } from "./data";
import type { FoundAdvocate } from "./data/cases-api";
import { addDays, addMonths } from "./format";
import { PSS_CASE_TYPE } from "./options";
import {
  accusedComplete,
  complainantComplete,
  resolveIntakeSlot,
  sectionComplete,
  signatories,
  witnessComplete,
  witnessEntered,
} from "./selectors";
import type { FilingDraft, StoredFileRef } from "./types";

const SEEDED_KEY = "dristi.filing.sampleDrafts.v1";
/**
 * A separate marker for the signature/payment samples added later. Kept apart from
 * `SEEDED_KEY` on purpose: that one is permanent once set (a discarded sample must stay
 * discarded), so folding a new fixture into the same version would mean re-running the
 * whole `for` loop below and reinserting *any* of the original six a person had already
 * thrown away, not just adding the new ones.
 */
const SIGN_SEEDED_KEY = "dristi.filing.sampleDrafts.sign.v1";
/** The two-advocate sample, added later still — its own marker for the same reason. */
const ADVOCATE_LINK_SEEDED_KEY = "dristi.filing.sampleDrafts.advocateLink.v1";
/**
 * Pending payment, reseeded after the oath moved into signing. A `pay-pending` sample
 * seeded before that carries every signature but no oath, so the queue now reads it as
 * Pending signature and the Pending payment tab opens empty. This marker rebuilds that
 * sample — only if it is still there, so a discarded one stays discarded — and adds a
 * second, so the tab and its bulk total have more than one row to show.
 */
const PAY_SEEDED_KEY = "dristi.filing.sampleDrafts.pay.v2";
/** Two Section 25 (PSA) drafts, so the Case type column has more than one value. */
const PSS_SEEDED_KEY = "dristi.filing.sampleDrafts.pss.v1";
/** The oath walkthrough sample, with fixed complainant ids — its own marker, as above. */
const OATH_DEMO_SEEDED_KEY = "dristi.filing.sampleDrafts.oathDemo.v1";

/**
 * The demand notice's service date, worked back from how many days the person should
 * have left: the drawer's 15 days after service start the cause of action, and the
 * complaint is due one calendar month after that (`limitationDeadline`). Negative days =
 * window closed.
 */
function servedFor(today: string, daysLeft: number): string {
  return addDays(addMonths(addDays(today, daysLeft), -1), -15);
}

type Sample = {
  id: string;
  complainant: string;
  accused: string;
  /** Days left on the clock; `null` means the notice dates are not entered yet. */
  daysLeft: number | null;
  /**
   * How far in the form the person got — drives both `lastStep` and the share done.
   * The three signature/payment reaches all carry a complete form (a draft does not
   * reach Sign with blank sections) and differ only in what `sign` itself holds:
   * `sign-you-pending` — sent, nobody has signed yet; `sign-them-pending` — sent, the
   * filer signed and the count on Pending signature is entirely someone else's; and
   * `pay-pending` — everyone signed, the court fee is what is left.
   */
  reach:
    | "start"
    | "parties"
    | "cheque"
    | "notice"
    | "most"
    | "sign-you-pending"
    | "sign-them-pending"
    | "pay-pending";
  savedDaysAgo: number;
  /**
   * A second complainant with their own advocate. Neither is at this keyboard, so their
   * signatures — and the complainant's oath — go out by link: the way to walk the link's
   * oath.
   */
  second?: { complainant: string; mobile: string; advocate: string; barNumber: string };
  /**
   * Complainant ids fixed as `<id>-c-1`, `<id>-c-2` instead of random, so a signing link
   * for this sample is the same URL in every browser.
   */
  fixedIds?: boolean;
};

const SAMPLES: Sample[] = [
  {
    id: "sample-draft-1",
    complainant: "Sainaba K.",
    accused: "Riyas M.",
    daysLeft: 12,
    reach: "most",
    savedDaysAgo: 1,
  },
  {
    id: "sample-draft-2",
    complainant: "Meera Nair",
    accused: "Anwar S.",
    daysLeft: 2,
    reach: "notice",
    savedDaysAgo: 0,
  },
  {
    id: "sample-draft-3",
    complainant: "Latha R.",
    accused: "Riya Jacob",
    daysLeft: 0,
    reach: "notice",
    savedDaysAgo: 3,
  },
  {
    id: "sample-draft-4",
    complainant: "Suresh Menon",
    accused: "K. Menon",
    daysLeft: -6,
    reach: "cheque",
    savedDaysAgo: 20,
  },
  {
    id: "sample-draft-5",
    complainant: "Joseph Mathew",
    accused: "",
    daysLeft: null,
    reach: "parties",
    savedDaysAgo: 5,
  },
  {
    id: "sample-draft-6",
    complainant: "",
    accused: "",
    daysLeft: null,
    reach: "start",
    savedDaysAgo: 8,
  },
];

/** Pending signature and Pending payment, one draft per state those tabs can be in. */
const SIGN_SAMPLES: Sample[] = [
  {
    id: "sample-draft-7",
    complainant: "Ragini Menon",
    accused: "Pavithran Nair",
    daysLeft: 14,
    reach: "sign-you-pending",
    savedDaysAgo: 0,
  },
  {
    id: "sample-draft-8",
    complainant: "Thankachan Varghese",
    accused: "Sunil Kumar T.",
    daysLeft: 9,
    reach: "sign-them-pending",
    savedDaysAgo: 1,
  },
  {
    id: "sample-draft-9",
    complainant: "Zeenath Beevi",
    accused: "Manoj Pillai",
    daysLeft: 11,
    reach: "pay-pending",
    savedDaysAgo: 2,
  },
];

/**
 * Two complainants, each with their own advocate. You are the first advocate and have
 * signed; the second advocate's signature, and the complainants' oaths, wait on links.
 */
export const ADVOCATE_LINK_SAMPLES: Sample[] = [
  {
    id: "sample-draft-10",
    complainant: "Priya Varghese",
    accused: "Shaji Thomas",
    daysLeft: 10,
    reach: "sign-them-pending",
    savedDaysAgo: 0,
    second: {
      complainant: "Fathima Rasheed",
      mobile: "9847055610",
      advocate: "Thomas Kurian",
      barNumber: "K/2204/2015",
    },
  },
];

/**
 * The oath walkthrough: the two-advocate sample again, with fixed complainant ids so
 * the second complainant's link (`OATH_DEMO_LINK`) works in any browser. The second
 * complainant's mobile is the blank demo litigant's (`lib/sign-in/demo-accounts.ts`),
 * and named as that account is ("Rajan K. Nair", `join-flow.tsx`), so signing in as
 * 9000000001 lists it on the home and puts the person in the complainant's seat.
 */
export const OATH_DEMO_SAMPLES: Sample[] = [
  {
    id: "sample-draft-14",
    complainant: "Meera Varghese",
    accused: "Joby Thomas",
    daysLeft: 12,
    reach: "sign-them-pending",
    savedDaysAgo: 0,
    second: {
      complainant: "Rajan K. Nair",
      mobile: "9000000001",
      advocate: "Thomas Kurian",
      barNumber: "K/2204/2015",
    },
    fixedIds: true,
  },
];

/** The second complainant's signing link on the oath walkthrough sample: e-sign, then oath. */
export const OATH_DEMO_LINK = "/sign?draft=sample-draft-14&as=sig-c-sample-draft-14-c-2";

/**
 * Section 25 of the Payment and Settlement Systems Act. There is no filing flow for it
 * yet, so these only fill a Drafts row and open the placeholder page.
 */
const PSS_SAMPLES: Sample[] = [
  {
    id: "sample-draft-11",
    complainant: "Kerala Gramin Bank",
    accused: "Biju Antony",
    daysLeft: null,
    reach: "parties",
    savedDaysAgo: 2,
  },
  {
    id: "sample-draft-12",
    complainant: "Muthoot Finance Ltd",
    accused: "Shabna N.",
    daysLeft: null,
    reach: "parties",
    savedDaysAgo: 6,
  },
];

/** Pending payment: the stale sample above, rebuilt, and one more. */
const PAY_SAMPLES: Sample[] = [
  {
    id: "sample-draft-13",
    complainant: "Abdul Rasheed P.",
    accused: "Vinod Kumar K.",
    daysLeft: 6,
    reach: "pay-pending",
    savedDaysAgo: 1,
  },
];

/** One sample as a draft. Exported so tests can check a fixture without IndexedDB. */
export function buildSampleDraft(sample: Sample, today: string): FilingDraft {
  const d = createBlankDraft(sample.id);
  // A sample was walked as far as it reaches; it carries no record of opened sections,
  // which reads as every one of them seen (`FilingDraft.visited`).
  delete d.visited;
  const savedOn = addDays(today, -sample.savedDaysAgo);
  d.createdAt = `${addDays(savedOn, -2)}T10:00:00.000Z`;
  d.updatedAt = `${savedOn}T15:30:00.000Z`;

  if (sample.reach === "start") {
    d.lastStep = "upload";
    return d;
  }

  const c = d.complainants[0];
  if (sample.fixedIds) c.id = `${sample.id}-c-1`;
  c.name = sample.complainant;
  c.mobile = "9847012233";
  c.verified = true;
  c.age = "44";
  c.res = {
    line1: "Puthenveedu, Market Road",
    city: "Kodungallur",
    pin: "680664",
    district: "Thrissur",
    state: "Kerala",
  };
  c.perm = { ...c.res };
  d.advocates[0].name = "Anjali Nair";
  d.advocates[0].barNumber = "K/1188/2011";
  if (sample.second) {
    const c2 = {
      ...blankComplainant(),
      name: sample.second.complainant,
      mobile: sample.second.mobile,
      verified: true,
      age: "39",
    };
    c2.res = {
      line1: "Kallingal House, Temple Road",
      city: "Kodungallur",
      pin: "680664",
      district: "Thrissur",
      state: "Kerala",
    };
    c2.perm = { ...c2.res };
    if (sample.fixedIds) c2.id = `${sample.id}-c-2`;
    d.complainants.push(c2);
    d.advocates.push({
      id: `${sample.id}-adv-2`,
      forComplainants: [1],
      name: sample.second.advocate,
      barNumber: sample.second.barNumber,
    });
  }
  if (sample.accused) {
    const a = d.accused[0];
    a.name = sample.accused;
    a.contacts = [{ mobile: "9846778811", email: "" }];
    a.addresses = [
      {
        addr: {
          line1: "Ashiyana, Beach Road",
          city: "Kodungallur",
          pin: "680664",
          district: "Thrissur",
          state: "Kerala",
        },
        police: "Kodungallur",
      },
    ];
  }
  d.lastStep = "accused";
  if (sample.reach === "parties") return d;

  const cheque = d.cheques[0];
  const served = sample.daysLeft === null ? addDays(today, -40) : servedFor(today, sample.daysLeft);
  cheque.dateOnCheque = addDays(served, -30);
  cheque.amount = "240000";
  cheque.chequeNumber = "447162";
  cheque.ifsc = "KLGB0040213";
  cheque.bankName = "Kerala Gramin Bank";
  cheque.bankBranch = "Chalakudy";
  cheque.accountNumber = "004501234567";
  cheque.presentDate = addDays(served, -20);
  cheque.returnDate = addDays(served, -18);
  cheque.returnReason = "funds-insufficient";
  d.lastStep = "cheque";
  if (sample.reach === "cheque" && sample.daysLeft === null) return d;

  const n = d.notices[0];
  n.natureDebt = "loan";
  n.dispatchDate = addDays(served, -3);
  n.modeService = "registered-post-ad";
  n.tracking = "RK123456789IN";
  n.delivered = "yes";
  n.deliveryDate = served;
  n.replied = "no";
  n.paymentStatus = "none";
  d.lastStep = "demand-notice";
  if (sample.reach === "cheque" || sample.reach === "notice") return d;

  const secondCheque = blankCheque();
  d.cheques.push({
    ...cheque,
    id: secondCheque.id,
    chequeNumber: "447163",
    amount: "85000",
    sameAsPrev: "yes",
  });
  d.jurisdiction.deposited = "yes";
  d.jurisdiction.ifsc = "SBIN0070123";
  d.jurisdiction.payeeBankName = "State Bank of India";
  d.jurisdiction.payeeBankBranch = "Kodungallur";
  d.jurisdiction.payeeFetched = true;
  d.jurisdiction.payeePolice = "Kodungallur";
  d.jurisdiction.drawerPolice = "Kodungallur";
  d.adr.finalRelief = "Direct the accused to pay the cheque amount with interest and costs.";
  d.lastStep = "witnesses";
  if (sample.reach === "most") return d;

  // Sent for signature, or further — everything through Witnesses is already filled
  // in above; nothing here invents a shorter path to Sign than the real one.
  d.lastStep = "sign";
  const sentAt = `${addDays(today, -sample.savedDaysAgo)}T11:00:00.000Z`;
  d.sign.requestedAt = sentAt;
  if (sample.reach === "sign-them-pending" || sample.reach === "pay-pending") {
    const { complainants, advocates } = signatories(d, null);
    for (const s of [...complainants, ...advocates]) {
      // `pay-pending` needs everyone; `sign-them-pending` needs only the filer's own —
      // the count on Pending signature is left entirely to the other party.
      if (sample.reach === "pay-pending" || s.you) {
        d.sign.signed[s.id] = { at: sentAt, with: "aadhaar" };
      }
      // Everyone not at this keyboard was sent their link when the filer sent it out.
      if (!s.you) d.sign.notified[s.id] = sentAt;
      // Only the fee is left on `pay-pending`, so everyone has sworn too. There is
      // no sample video, which the roster states rather than hides.
      if (sample.reach === "pay-pending" && s.oathTaken === false) {
        d.sign.oaths[s.id] = { at: sentAt, video: null };
      }
    }
  }
  return d;
}

let seeding: Promise<void> | null = null;

/** Seed one batch of samples, by its own marker, unless it already ran. */
async function seedOnce(
  key: string,
  samples: Sample[],
  today: string,
  caseType: FilingDraft["caseType"] = "s138",
): Promise<void> {
  if (window.localStorage.getItem(key)) return;
  const repo = getRepository();
  for (const sample of samples) {
    const existing = await repo.getDraft(sample.id);
    if (!existing) await repo.putDraft({ ...buildSampleDraft(sample, today), caseType });
  }
  window.localStorage.setItem(key, new Date().toISOString());
}

/** Rebuild the samples that are already stored (never revive a discarded one), then seed the new ones. */
async function reseedPayOnce(today: string): Promise<void> {
  if (window.localStorage.getItem(PAY_SEEDED_KEY)) return;
  const repo = getRepository();
  for (const sample of SIGN_SAMPLES.filter((s) => s.reach === "pay-pending")) {
    if (await repo.getDraft(sample.id)) await repo.putDraft(buildSampleDraft(sample, today));
  }
  for (const sample of PAY_SAMPLES) {
    if (!(await repo.getDraft(sample.id))) await repo.putDraft(buildSampleDraft(sample, today));
  }
  window.localStorage.setItem(PAY_SEEDED_KEY, new Date().toISOString());
}

/**
 * Sandbox reset: every sample filing back as it was first seeded, including one the
 * person discarded or signed. Their own drafts are left alone.
 */
export async function resetSampleDrafts(): Promise<void> {
  // Sample filings are sandbox data: against the backend there is nothing to put back.
  if (!IS_SANDBOX) return;
  const repo = getRepository();
  const today = new Date().toISOString().slice(0, 10);
  const batches: [Sample[], FilingDraft["caseType"]][] = [
    [SAMPLES, "s138"],
    [SIGN_SAMPLES, "s138"],
    [ADVOCATE_LINK_SAMPLES, "s138"],
    [PAY_SAMPLES, "s138"],
    [PSS_SAMPLES, PSS_CASE_TYPE.code],
    [OATH_DEMO_SAMPLES, "s138"],
  ];
  for (const [samples, caseType] of batches) {
    for (const sample of samples)
      await repo.putDraft({ ...buildSampleDraft(sample, today), caseType });
  }
}

/** Seed the samples once per browser. Safe to call on every read; it does nothing after the first time. */
export function ensureSampleDrafts(): Promise<void> {
  if (seeding) return seeding;
  seeding = (async () => {
    try {
      // Only the sandbox is seeded; the backend holds real filings.
      if (typeof window === "undefined" || !IS_SANDBOX) return;
      const today = new Date().toISOString().slice(0, 10);
      await seedOnce(SEEDED_KEY, SAMPLES, today);
      await seedOnce(SIGN_SEEDED_KEY, SIGN_SAMPLES, today);
      await seedOnce(ADVOCATE_LINK_SEEDED_KEY, ADVOCATE_LINK_SAMPLES, today);
      await reseedPayOnce(today);
      await seedOnce(PSS_SEEDED_KEY, PSS_SAMPLES, today, PSS_CASE_TYPE.code);
      await seedOnce(OATH_DEMO_SEEDED_KEY, OATH_DEMO_SAMPLES, today);
    } catch {
      /* storage blocked — the queue simply opens empty */
    }
  })();
  return seeding;
}

/* ───────────────────── Sandbox: fill what is still required ───────────────────── */

/** A placeholder page saved for each required document the fill adds. */
export type SandboxPage = { ref: StoredFileRef; title: string };

/**
 * Every section complete, for a demo: what the filer finished is kept, and each section
 * that is not complete takes the sample's values. The cheques, notices and jurisdiction
 * move together, because their dates are checked against each other. A started witness
 * that is not complete is dropped (witnesses are optional), and an emptied affidavit goes
 * back to the one composed from the case. Each required document still missing gets a
 * placeholder page, returned so the caller can store it. Pure: `advocate` comes from the
 * register search and `today` from the caller.
 */
export function fillRequiredDraft(
  source: FilingDraft,
  today: string,
  advocate: FoundAdvocate,
): { draft: FilingDraft; pages: SandboxPage[] } {
  const d = structuredClone(source);
  const sample = buildSampleDraft(
    {
      id: d.id,
      complainant: "Dhara R.",
      accused: "Riya Jacob",
      daysLeft: 20,
      reach: "most",
      savedDaysAgo: 0,
    },
    today,
  );
  const [sampleComplainant] = sample.complainants;
  const [sampleAccused] = sample.accused;

  d.complainants = d.complainants.map((c) =>
    complainantComplete(c) ? c : { ...structuredClone(sampleComplainant), id: c.id },
  );
  if (!sectionComplete(d, "advocate")) {
    const [first, ...rest] = d.advocates;
    d.advocates = [
      { ...first, advocateId: advocate.id, name: advocate.name, barNumber: advocate.barNumber },
      ...rest,
    ];
  }
  d.accused = d.accused.map((a) =>
    accusedComplete(a) ? a : { ...structuredClone(sampleAccused), id: a.id },
  );
  if (
    !sectionComplete(d, "cheque") ||
    !sectionComplete(d, "demand-notice") ||
    !sectionComplete(d, "jurisdiction")
  ) {
    d.cheques = sample.cheques.map((c) => ({ ...c, accountNumber: "004501234567" }));
    d.notices = structuredClone(sample.notices);
    d.jurisdiction = structuredClone(sample.jurisdiction);
  }
  if (!sectionComplete(d, "adr-prayer")) {
    d.adr.finalRelief =
      "<p>Direct the accused to pay the cheque amount with interest and costs.</p>";
    d.adr.interimRelief =
      "<p>Direct the accused to deposit 20% of the cheque amount under Section 143A.</p>";
  }
  d.witnesses = d.witnesses.filter((w) => !witnessEntered(w) || witnessComplete(w));
  if (!sectionComplete(d, "affidavit")) d.affidavitProvided = false;

  // Documents follow the case, so they are listed once the sections above are settled.
  syncIntakeCounts(d);
  d.documents = buildDocumentGroups(d);
  const pages: SandboxPage[] = [];
  for (const doc of d.documents.flatMap((g) => g.docs)) {
    if (!doc.required || doc.file) continue;
    const ref: StoredFileRef = {
      id: `sandbox-fill-${crypto.randomUUID()}`,
      name: `${doc.name}.svg`,
      size: 0,
      type: "image/svg+xml",
      ext: "SVG",
    };
    pages.push({ ref, title: doc.name });
    // A row that mirrors an upload slot shows the slot's file, so the file goes there.
    const slot = doc.intakeKey ? resolveIntakeSlot(d.intake, doc.intakeKey) : undefined;
    if (slot) slot.file = ref;
    else doc.file = ref;
  }
  d.documents = buildDocumentGroups(d);
  return { draft: d, pages };
}

const esc = (text: string) => text.replace(/[<>&"]/g, "");

/** A sample cheque drawn from the draft's own cheque, small print and all, to read off. */
function sampleChequeSvg(c: FilingDraft["cheques"][number] | undefined): string {
  const amount = c?.amount ? `₹ ${Number(c.amount).toLocaleString("en-IN")}/-` : "₹";
  const t = (x: number, y: number, size: number, text: string, extra = "", family = "sans-serif") =>
    `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" fill="#1f2a44" ${extra}>${esc(text)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="720" viewBox="0 0 1600 720">
<rect width="1600" height="720" fill="#eef4f1"/><rect x="16" y="16" width="1568" height="688" fill="none" stroke="#9fb8ad" stroke-width="3"/>
${t(48, 84, 40, c?.bankName || "Sample Bank", 'font-weight="700"')}
${t(48, 122, 22, `Branch: ${c?.bankBranch || "Main branch"}   IFSC: ${c?.ifsc || "SBIN0000001"}`)}
${t(1180, 84, 24, "Date")}<rect x="1260" y="56" width="300" height="40" fill="#fff" stroke="#9fb8ad"/>${t(1276, 86, 26, c?.dateOnCheque || "")}
${t(48, 210, 26, "Pay")}<line x1="110" y1="214" x2="1250" y2="214" stroke="#9fb8ad" stroke-width="2"/>${t(130, 204, 30, "Sample payee", 'font-style="italic"')}
${t(48, 290, 26, "Rupees")}<line x1="150" y1="294" x2="1250" y2="294" stroke="#9fb8ad" stroke-width="2"/>${t(170, 284, 28, "Sample amount in words only", 'font-style="italic"')}
<rect x="1280" y="250" width="280" height="60" fill="#fff" stroke="#1f2a44" stroke-width="2"/>${t(1296, 292, 30, amount, 'font-weight="700"')}
${t(48, 380, 24, `A/c No. ${c?.accountNumber || "000000000000"}`)}
${t(1180, 520, 22, "Authorised signatory")}<line x1="1150" y1="490" x2="1560" y2="490" stroke="#9fb8ad"/>
<rect x="0" y="600" width="1600" height="120" fill="#fff"/>
${t(120, 672, 40, `⑈${c?.chequeNumber || "000000"}⑈ 682002${"0"}12⑆ ${(c?.accountNumber || "000000").slice(-6)}⑈ 29`, 'letter-spacing="6"', "monospace")}
${t(1130, 150, 26, "SAMPLE · NOT A REAL CHEQUE", 'font-weight="700" style="fill:#b4432f"')}
</svg>`;
}

/** A sample return memo for the draft's cheque. */
function sampleMemoSvg(c: FilingDraft["cheques"][number] | undefined): string {
  const rows: [string, string][] = [
    ["Cheque number", c?.chequeNumber || ""],
    ["Cheque date", c?.dateOnCheque || ""],
    ["Amount", c?.amount ? `₹ ${Number(c.amount).toLocaleString("en-IN")}` : ""],
    ["Drawn on", `${c?.bankName || ""}, ${c?.bankBranch || ""}`],
    ["Presented on", c?.presentDate || ""],
    ["Returned on", c?.returnDate || ""],
    ["Reason for return", (c?.returnReason || "").replace(/-/g, " ")],
  ];
  const lines = rows
    .map(
      ([k, v], i) =>
        `<text x="96" y="${420 + i * 70}" font-family="sans-serif" font-size="30" fill="#555">${esc(k)}</text><text x="560" y="${420 + i * 70}" font-family="sans-serif" font-size="30" fill="#111">${esc(v)}</text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754">
<rect width="1240" height="1754" fill="#fff"/>
<text x="96" y="160" font-family="sans-serif" font-size="46" font-weight="700" fill="#111">${esc(c?.bankName || "Sample Bank")}</text>
<text x="96" y="210" font-family="sans-serif" font-size="28" fill="#555">${esc(c?.bankBranch || "")}</text>
<text x="96" y="320" font-family="sans-serif" font-size="38" font-weight="700" fill="#111">CHEQUE RETURN MEMO</text>
${lines}
<text x="96" y="1000" font-family="sans-serif" font-size="28" fill="#b4432f" font-weight="700">SAMPLE · NOT A REAL MEMO</text>
</svg>`;
}

/**
 * A sandbox page for a document the fill added: a drawn cheque or return memo carrying the
 * draft's own values, so the source panel has real small print to zoom into; any other
 * document a plain page that says what it stands in for. All are marked as samples.
 */
function sandboxPageBlob(title: string, draft: FilingDraft): Blob {
  const n = Number(/(\d+)\s*$/.exec(title)?.[1] ?? "1");
  const cheque = draft.cheques[n - 1] ?? draft.cheques[0];
  const safe = esc(title);
  const svg = /^cheque return memo/i.test(title)
    ? sampleMemoSvg(cheque)
    : /^cheque\b/i.test(title)
      ? sampleChequeSvg(cheque)
      : `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="1754" viewBox="0 0 1240 1754"><rect width="1240" height="1754" fill="#fff"/><text x="96" y="180" font-family="sans-serif" font-size="44" fill="#222">${safe}</text><text x="96" y="250" font-family="sans-serif" font-size="30" fill="#777">Sandbox placeholder. Not a real document.</text>${Array.from({ length: 18 }, (_, i) => `<rect x="96" y="${340 + i * 56}" width="${i % 5 === 4 ? 620 : 1040}" height="18" rx="4" fill="#e6e6e6"/>`).join("")}</svg>`;
  return new Blob([svg], { type: "image/svg+xml" });
}

/**
 * Sandbox only: fill every section this draft still needs, so it can go on to signing.
 * Takes the first advocate on the sandbox register and stores a placeholder page for each
 * required document added. Returns the filled draft for the store to commit.
 */
export async function fillRequiredForSandbox(
  draft: FilingDraft,
  today: string,
): Promise<FilingDraft> {
  if (!IS_SANDBOX) throw new Error("Filling a draft is a sandbox shortcut.");
  const [advocate] = await getCaseFilingRepository().searchAdvocates("anjali");
  if (!advocate) throw new Error("The sandbox advocate register is empty.");
  const { draft: filled, pages } = fillRequiredDraft(draft, today, advocate);
  const repo = getRepository();
  await Promise.all(
    pages.map(({ ref, title }) => {
      const blob = sandboxPageBlob(title, filled);
      return repo.putFile({ ...ref, size: blob.size, blob, createdAt: new Date().toISOString() });
    }),
  );
  return filled;
}
