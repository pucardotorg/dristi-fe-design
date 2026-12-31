import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blankCheque,
  blankComplainant,
  buildDocumentGroups,
  caseRecordGroup,
  createBlankDraft,
  intakePartyGroup,
  migrateDraft,
  removeCaseRecord,
  syncIntakeCounts,
  UPLOAD_INTERRUPTED,
} from "./blank";
import { FINAL_RELIEF_TEMPLATE } from "./options";
import { draftProgress, sectionComplete, sectionState } from "./selectors";
import type { FilingDraft } from "./types";

/**
 * Drafts on disk are written by whichever branch ran last on this origin. The settlement
 * lineage renamed `adr` to `settlement` and deleted the old block, so a draft can come
 * back missing a field every selector here reads. These check that reading one is boring.
 */
describe("migrateDraft — witnesses", () => {
  it("gives a draft saved with no witnesses its blank row back", () => {
    const draft = createBlankDraft("draft-no-witnesses");
    draft.witnesses = [];
    const [w, ...rest] = migrateDraft(draft).witnesses;
    assert.equal(rest.length, 0);
    assert.equal(w.fullName, "");
  });
});

describe("migrateDraft — drafts written by another branch", () => {
  /** A draft as `feature/settlement-options` leaves it: no `adr`, version 4. */
  function settlementShaped(): FilingDraft {
    const draft = createBlankDraft("draft-settlement") as Omit<FilingDraft, "version"> & {
      settlement?: unknown;
      version: number;
    };
    delete (draft as { adr?: unknown }).adr;
    draft.settlement = {
      willing: "no",
      otherDetails: "Nothing further.",
      interimRelief: "<p>Interim as typed</p>",
      finalRelief: "<p>Final as typed</p>",
      mode: "packaged",
      offers: [],
    };
    draft.lastStep = "settlement" as FilingDraft["lastStep"];
    draft.version = 4;
    return draft as FilingDraft;
  }

  it("carries the prayer across rather than resetting it to the template", () => {
    const draft = migrateDraft(settlementShaped());
    assert.equal(draft.adr.finalRelief, "<p>Final as typed</p>");
    assert.equal(draft.adr.interimRelief, "<p>Interim as typed</p>");
    assert.equal(draft.adr.otherDetails, "Nothing further.");
    assert.equal(draft.adr.adr, "no");
  });

  it("gives an older draft's accused no no-contact declaration", () => {
    const draft = createBlankDraft("draft-old-accused");
    delete (draft.accused[0] as { contactUnknownDeclaredAt?: unknown }).contactUnknownDeclaredAt;
    assert.equal(migrateDraft(draft).accused[0].contactUnknownDeclaredAt, null);
  });

  it("leaves the settlement block alone, so the offer ladder survives a trip back", () => {
    const draft = migrateDraft(settlementShaped()) as FilingDraft & {
      settlement?: { offers?: unknown[] };
    };
    assert.ok(draft.settlement, "settlement was deleted");
  });

  it("moves a step id this branch does not have onto one it does", () => {
    assert.equal(migrateDraft(settlementShaped()).lastStep, "adr-prayer");
  });

  it("lets the selectors that took the filings screen down run", () => {
    const draft = migrateDraft(settlementShaped());
    assert.equal(sectionComplete(draft, "adr-prayer"), true);
    assert.equal(typeof draftProgress(draft, draft), "number");
  });

  it("falls back to the template when there is no settlement block either", () => {
    const bare = createBlankDraft("draft-bare");
    delete (bare as { adr?: unknown }).adr;
    assert.equal(migrateDraft(bare).adr.finalRelief, FINAL_RELIEF_TEMPLATE);
  });

  it("survives a draft missing whole blocks", () => {
    const gutted = createBlankDraft("draft-gutted");
    for (const key of [
      "intake",
      "complainants",
      "accused",
      "cheques",
      "notices",
      "jurisdiction",
      "witnesses",
      "documents",
      "sign",
      "dismissed",
    ]) {
      delete (gutted as unknown as Record<string, unknown>)[key];
    }
    const draft = migrateDraft(gutted);
    assert.equal(draft.version, 7);
    assert.equal(typeof draftProgress(draft, draft), "number");
  });

  it("reopens on the first screen when lastStep is an id no branch's migration named", () => {
    const draft = createBlankDraft("draft-unknown-step");
    draft.lastStep = "not-a-real-step" as FilingDraft["lastStep"];
    assert.equal(migrateDraft(draft).lastStep, "complainant");
  });
});

/* The intake screen before the form is gone (owner, 2026-12-03). */
describe("the first screen of a draft", () => {
  it("opens a new draft on Complainant", () => {
    assert.equal(createBlankDraft("draft-new").lastStep, "complainant");
  });

  it("reopens a draft left on the old intake screen on Complainant", () => {
    const draft = createBlankDraft("draft-left-on-intake");
    draft.lastStep = "upload";
    assert.equal(migrateDraft(draft).lastStep, "complainant");
  });
});

/**
 * Signing used to be one flat choice recorded only once somebody had signed. It is now
 * a decision about the filing — digital or a copy signed on paper — plus the instrument
 * each signature was actually made with.
 */
describe("migrateDraft — the two-level signing model", () => {
  /** A draft as the previous signing lineage leaves it. */
  function signShaped(mode: string | null, signed: Record<string, unknown>): FilingDraft {
    const draft = createBlankDraft("draft-sign");
    const sign = draft.sign as unknown as Record<string, unknown>;
    sign.mode = mode;
    sign.signed = signed;
    delete sign.requestedAt;
    delete sign.notified;
    return draft;
  }

  it("presumes digital signing when nothing was ever chosen", () => {
    const draft = migrateDraft(signShaped(null, {}));
    assert.equal(draft.sign.mode, "digital");
    assert.equal(draft.sign.requestedAt, null);
    assert.deepEqual(draft.sign.notified, {});
  });

  it("keeps both old digital routes as digital, and remembers which instrument signed", () => {
    const esign = migrateDraft(signShaped("esign", { "sig-a-1": true }));
    assert.equal(esign.sign.mode, "digital");
    assert.equal(esign.sign.signed["sig-a-1"].with, "aadhaar");

    const dsc = migrateDraft(signShaped("dsc", { "sig-a-1": true }));
    assert.equal(dsc.sign.mode, "digital");
    assert.equal(dsc.sign.signed["sig-a-1"].with, "dsc");
  });

  it("reads an uploaded copy's signatures as made on paper", () => {
    const draft = migrateDraft(signShaped("upload", { "sig-c-1": true }));
    assert.equal(draft.sign.mode, "upload");
    assert.equal(draft.sign.signed["sig-c-1"].with, "paper");
  });

  it("treats a draft that already holds signatures as one that was sent for signature", () => {
    const asked = migrateDraft(signShaped("esign", { "sig-a-1": true }));
    assert.equal(asked.sign.requestedAt, asked.updatedAt);

    const untouched = migrateDraft(signShaped("esign", {}));
    assert.equal(untouched.sign.requestedAt, null);
  });

  it("drops a signatory whose signature was recorded as false", () => {
    const draft = migrateDraft(signShaped("esign", { "sig-a-1": false }));
    assert.equal("sig-a-1" in draft.sign.signed, false);
  });
});

describe("createBlankDraft — who is filing", () => {
  const account = {
    name: "Asha Menon",
    mobile: "9876543210",
    email: "asha@example.com",
    barNumber: "",
  };

  it("starts a litigant's filing with them as the first complainant", () => {
    const draft = createBlankDraft("d-litigant", { ...account, role: "LITIGANT" });
    const [c] = draft.complainants;
    assert.equal(c.name, "Asha Menon");
    assert.equal(c.mobile, "9876543210");
    assert.equal(c.email, "asha@example.com");
    assert.equal(draft.advocates[0].name, "");
  });

  it("leaves the complainant blank for an advocate, and fills in the advocate card", () => {
    const draft = createBlankDraft("d-advocate", {
      ...account,
      role: "ADVOCATE",
      barNumber: "K/0421/2004",
    });
    assert.equal(draft.complainants[0].name, "");
    assert.equal(draft.complainants[0].mobile, "");
    assert.equal(draft.advocates[0].name, "Asha Menon");
    assert.equal(draft.advocates[0].barNumber, "K/0421/2004");
  });

  it("prefills nothing when the account could not be read", () => {
    const draft = createBlankDraft("d-unknown", { ...account, role: null });
    assert.equal(draft.complainants[0].name, "");
    assert.equal(draft.advocates[0].name, "");
  });
});

describe("sectionComplete — advocate", () => {
  it("counts an advocate only once the search has found them", () => {
    const draft = createBlankDraft("d-adv");
    draft.advocates[0] = { ...draft.advocates[0], name: "Anitha R", barNumber: "K/0421/2004" };
    assert.equal(sectionComplete(draft, "advocate"), false);
    draft.advocates[0].advocateId = "adv-1";
    assert.equal(sectionComplete(draft, "advocate"), true);
  });
});

describe("sectionComplete — affidavit", () => {
  it("is complete by default (always composed), and shows done once the step is opened", () => {
    const draft = createBlankDraft("draft-affidavit");
    assert.equal(sectionComplete(draft, "affidavit"), true);
    // Not done until seen — the tick is held back until the step is opened.
    assert.equal(sectionState(draft, "affidavit", draft), "untouched");
    draft.visited = ["affidavit"];
    assert.equal(sectionState(draft, "affidavit", draft), "done");
  });
});

describe("draftProgress — only what the person has done", () => {
  it("starts a blank draft at 0%, though the prayer and witnesses are complete by default", () => {
    const draft = createBlankDraft("draft-blank-progress");
    assert.equal(sectionComplete(draft, "adr-prayer"), true);
    assert.equal(draftProgress(draft, draft), 0);
    assert.equal(sectionState(draft, "adr-prayer", draft), "untouched");
  });

  it("counts a default-complete section once it has been opened", () => {
    const draft = createBlankDraft("draft-opened-progress");
    draft.visited = ["complainant", "adr-prayer"];
    assert.equal(sectionState(draft, "complainant", draft), "started");
    assert.equal(sectionState(draft, "adr-prayer", draft), "done");
    assert.ok(draftProgress(draft, draft) > 0);
  });

  it("after Preview, marks every unfinished section as in progress, as the dialog lists it", () => {
    const draft = createBlankDraft("draft-after-preview");
    draft.visited = ["complainant", "preview"];
    assert.equal(sectionState(draft, "documents", draft), "started");
    // Complete by default but never opened: still not news.
    assert.equal(sectionState(draft, "adr-prayer", draft), "untouched");
  });

  it("gives Preview no in-progress mark, only a tick once everything is complete", () => {
    const draft = createBlankDraft("draft-preview-mark");
    draft.visited = ["preview"];
    assert.equal(sectionState(draft, "preview", draft), "untouched");
  });

  it("reads a draft saved before sections were tracked as walked up to where it was left", () => {
    const draft = createBlankDraft("draft-legacy-progress");
    delete draft.visited;
    draft.lastStep = "adr-prayer";
    assert.equal(sectionState(draft, "adr-prayer", draft), "done");
    assert.equal(sectionState(draft, "complainant", draft), "started");
    assert.equal(sectionState(draft, "documents", draft), "untouched");
  });
});

/**
 * Each cheque's intake group used to carry its own demand notice and proofs. The documents
 * are counted per cheque (`DCM-1`, `DCM-2`) and per notice (`DCM-3`…`DCM-6`) now, so an
 * older draft's notice uploads move to notice groups without losing a file.
 */
describe("migrateDraft — notice documents counted apart from cheques", () => {
  const file = (id: string) => ({
    id,
    name: `${id}.pdf`,
    size: 1,
    type: "application/pdf",
    ext: "PDF",
  });

  /** Two cheques, each group holding the six old slots, the second keyed after a re-add. */
  function perChequeShaped(): FilingDraft {
    const draft = createBlankDraft("draft-per-cheque");
    const old = (n: string, sfx = "") =>
      ["f", "m", "dn", "dp", "ad", "rp"].map((k) => ({
        key: `c${n}${k}${sfx}`,
        docType: "other" as const,
        label: k,
        required: true,
        file: null as ReturnType<typeof file> | null,
      }));
    draft.intake.cheques = [
      { n: 1, slots: old("1") },
      { n: 2, slots: old("2", "-2") },
    ];
    draft.intake.cheques[0].slots[2].file = file("notice-1");
    draft.intake.cheques[1].slots[4].file = file("ad-2");
    draft.documents = [
      {
        id: "case",
        title: "Case details",
        docs: [
          { id: "d1", name: "Demand notice 1", required: true, intakeKey: "c1dn", file: null },
        ],
      },
    ] as FilingDraft["documents"];
    delete (draft.intake as { notices?: unknown }).notices;
    return draft;
  }

  it("leaves each cheque group holding only the cheque and its memo", () => {
    const draft = migrateDraft(perChequeShaped());
    assert.deepEqual(
      draft.intake.cheques.map((g) => g.slots.map((s) => s.key)),
      [
        ["c1f", "c1m"],
        ["c2f-2", "c2m-2"],
      ],
    );
  });

  it("moves the notice slots, files and all, to notice groups under n-keys", () => {
    const draft = migrateDraft(perChequeShaped());
    assert.deepEqual(
      draft.intake.notices.map((g) => g.slots.map((s) => s.key)),
      [
        ["n1dn", "n1dp", "n1ad", "n1rp"],
        ["n2dn-2", "n2dp-2", "n2ad-2", "n2rp-2"],
      ],
    );
    assert.equal(draft.intake.notices[0].slots[0].file?.id, "notice-1");
    assert.equal(draft.intake.notices[1].slots[2].file?.id, "ad-2");
  });

  it("re-points the list of documents at the new keys", () => {
    const draft = migrateDraft(perChequeShaped());
    assert.equal(draft.documents[0].docs[0].intakeKey, "n1dn");
  });

  it("leaves a current draft alone", () => {
    const fresh = createBlankDraft("draft-current");
    const before = JSON.stringify(fresh.intake);
    assert.equal(JSON.stringify(migrateDraft(fresh).intake), before);
  });
});

/**
 * The form's cheques and notices and the upload groups that hold their documents are kept
 * the same in number, whichever side adds one — or the list of documents never asks for a
 * cheque added on the Cheque step.
 */
describe("syncIntakeCounts — form and documents stay in step", () => {
  const names = (d: FilingDraft) =>
    buildDocumentGroups(d)
      .find((g) => g.id === "case")!
      .docs.map((x) => x.name);

  it("asks for a second cheque's documents once the Cheque step adds it", () => {
    const draft = createBlankDraft("draft-form-cheque");
    draft.cheques.push(blankCheque());
    syncIntakeCounts(draft);
    assert.equal(draft.intake.cheques.length, 2);
    assert.ok(names(draft).includes("Cheque 2"));
    assert.ok(names(draft).includes("Cheque return memo 2"));
    assert.ok(names(draft).includes("Legal demand notice"), "one notice stays unnumbered");
  });

  it("gives the form a notice once the upload step adds one", () => {
    const draft = createBlankDraft("draft-upload-notice");
    draft.intake.notices.push({ n: 2, slots: [] });
    syncIntakeCounts(draft);
    assert.equal(draft.notices.length, 2);
  });

  it("removes a cheque from both sides and renumbers the groups after it", () => {
    const draft = createBlankDraft("draft-remove");
    draft.cheques.push(blankCheque(), blankCheque());
    syncIntakeCounts(draft);
    removeCaseRecord(draft, "cheque", 0);
    assert.equal(draft.cheques.length, 2);
    assert.deepEqual(
      draft.intake.cheques.map((g) => g.n),
      [1, 2],
    );
  });

  it("names the upload group a removal takes, so its files can be discarded first", () => {
    const draft = createBlankDraft("draft-group");
    draft.cheques.push(blankCheque());
    syncIntakeCounts(draft);
    assert.equal(caseRecordGroup(draft, "cheque", 1), draft.intake.cheques[1]);
  });

  it("keeps the last cheque", () => {
    const draft = createBlankDraft("draft-last");
    assert.equal(caseRecordGroup(draft, "cheque", 0), undefined);
    removeCaseRecord(draft, "cheque", 0);
    assert.equal(draft.cheques.length, 1);
    assert.equal(draft.intake.cheques.length, 1);
  });

  it("still shows the remaining cheque's file after the first cheque is removed", () => {
    const draft = createBlankDraft("draft-renumber");
    draft.cheques.push(blankCheque());
    syncIntakeCounts(draft);
    const file = { id: "f2", name: "c2.pdf", size: 1, type: "application/pdf", ext: "PDF" };
    draft.intake.cheques[1].slots[0].file = file;
    removeCaseRecord(draft, "cheque", 0);
    // The group that was cheque 2 keeps its `c2f` key but is cheque 1 now.
    const row = buildDocumentGroups(draft)[0].docs.find((d) => d.name === "Cheque");
    assert.equal(row?.file?.id, "f2");
  });
});

describe("syncIntakeCounts — every party is a complainant", () => {
  it("gives a complainant added on the form a party card", () => {
    const draft = createBlankDraft("draft-form-complainant");
    draft.complainants.push(blankComplainant());
    syncIntakeCounts(draft);
    assert.equal(draft.intake.parties.length, 2);
  });

  it("gives a party added on the upload step a complainant", () => {
    const draft = createBlankDraft("draft-upload-party");
    draft.intake.parties.push(intakePartyGroup(2));
    syncIntakeCounts(draft);
    assert.equal(draft.complainants.length, 2);
  });

  it("removes a complainant with their card, and from the advocates acting for them", () => {
    const draft = createBlankDraft("draft-remove-complainant");
    draft.complainants.push(blankComplainant(), blankComplainant());
    syncIntakeCounts(draft);
    const [, second, third] = draft.complainants;
    draft.advocates[0].forComplainants = [0, 2];
    removeCaseRecord(draft, "party", 0);
    assert.deepEqual(
      draft.complainants.map((c) => c.id),
      [second.id, third.id],
    );
    assert.deepEqual(
      draft.intake.parties.map((g) => g.n),
      [1, 2],
    );
    assert.deepEqual(draft.advocates[0].forComplainants, [1]);
  });

  it("lists a complainant's documents from their own card after a removal", () => {
    const draft = createBlankDraft("draft-complainant-docs");
    draft.complainants.push(blankComplainant());
    syncIntakeCounts(draft);
    const file = { id: "id2", name: "pan.pdf", size: 1, type: "application/pdf", ext: "PDF" };
    draft.intake.parties[1].slots[0].file = file;
    removeCaseRecord(draft, "party", 0);
    const group = buildDocumentGroups(draft).find((g) => g.id === "complainant-1");
    assert.equal(group?.docs[0].file?.id, "id2");
  });
});

describe("migrateDraft — an upload cut short by a reload", () => {
  const FILE = { id: "f1", name: "scan.pdf", size: 10, type: "application/pdf", ext: "PDF" };

  it("offers the file again instead of leaving it saving forever", () => {
    const draft = createBlankDraft("draft-interrupted");
    const slot = draft.intake.cheques[0].slots[0];
    slot.file = FILE;
    slot.syncing = true;
    draft.documents = buildDocumentGroups(draft);
    draft.documents[0].docs.push({
      id: "custom",
      name: "Ledger",
      required: false,
      file: FILE,
      quality: null,
      digital: false,
      custom: true,
      syncing: true,
    });

    const migrated = migrateDraft(draft);
    const custom = migrated.documents[0].docs.find((d) => d.id === "custom");
    for (const record of [migrated.intake.cheques[0].slots[0], custom]) {
      assert.equal(record?.syncing, false);
      assert.equal(record?.syncError, UPLOAD_INTERRUPTED);
    }
  });

  it("leaves a file already saved to the case alone", () => {
    const draft = createBlankDraft("draft-saved");
    const slot = draft.intake.cheques[0].slots[0];
    slot.file = FILE;
    slot.caseDocumentId = "doc-1";
    slot.syncing = true;

    const migrated = migrateDraft(draft).intake.cheques[0].slots[0];
    assert.equal(migrated.syncing, false);
    assert.equal(migrated.syncError, undefined);
  });
});

describe("the PoA holder's identity proof (DCM-10)", () => {
  const FILE = { id: "f-hid", name: "aadhaar.jpg", size: 1, type: "image/jpeg", ext: "JPG" };

  function rowNames(draft: FilingDraft): string[] {
    return (draft.documents.find((g) => g.id === "complainant-1")?.docs ?? []).map((d) => d.name);
  }

  function holderRow(draft: FilingDraft) {
    return draft.documents.flatMap((g) => g.docs).find((d) => d.name === "ID card · PoA holder");
  }

  it("gives every party upload group a slot for it, after the power of attorney", () => {
    assert.deepEqual(
      intakePartyGroup(2).slots.map((s) => s.docType),
      ["id-proof", "poa", "poa-holder-id-proof", "vakalatnama"],
    );
    assert.equal(intakePartyGroup(2).slots[2].required, false);
  });

  it("is listed, and required, only when the complainant acts through a PoA holder", () => {
    const draft = createBlankDraft("draft-poa-id");
    draft.complainants[0].poa = "no";
    draft.documents = buildDocumentGroups(draft);
    assert.equal(holderRow(draft), undefined);

    draft.complainants[0].poa = "yes";
    draft.documents = buildDocumentGroups(draft);
    assert.deepEqual(rowNames(draft), [
      "ID card",
      "Power of attorney authorisation",
      "ID card · PoA holder",
      "Vakalatnama",
    ]);
    assert.equal(holderRow(draft)?.required, true);
    assert.equal(holderRow(draft)?.intakeKey, "p1phid");
  });

  it("keeps an uploaded file's row, no longer required, after the answer turns to no", () => {
    const draft = createBlankDraft("draft-poa-id-kept");
    const slot = draft.intake.parties[0].slots.find((s) => s.docType === "poa-holder-id-proof");
    assert.ok(slot);
    slot.file = FILE;
    draft.complainants[0].poa = "no";
    draft.documents = buildDocumentGroups(draft);
    assert.equal(holderRow(draft)?.required, false);
    assert.deepEqual(holderRow(draft)?.file, FILE);
  });

  it("is added to an older draft's party groups, once, and listed when needed", () => {
    const draft = createBlankDraft("draft-poa-id-old");
    draft.intake.parties[0].slots = draft.intake.parties[0].slots.filter(
      (s) => s.docType !== "poa-holder-id-proof",
    );
    draft.complainants[0].poa = "yes";
    draft.documents = buildDocumentGroups(draft);
    assert.equal(holderRow(draft), undefined);

    const migrated = migrateDraft(migrateDraft(draft));
    assert.deepEqual(
      migrated.intake.parties[0].slots.map((s) => s.key),
      ["p1id", "p1poa", "p1phid", "p1vak"],
    );
    assert.ok(holderRow(migrated));
  });
});

/* The list of documents follows PRD §14 (`DCM-1`…`DCM-12`) and its names (owner, 2026-12-03). */
describe("buildDocumentGroups — the PRD's checklist", () => {
  const all = (d: FilingDraft) => buildDocumentGroups(d).flatMap((g) => g.docs);
  const named = (d: FilingDraft, name: string) => all(d).find((x) => x.name === name);
  const FILE = { id: "f", name: "x.pdf", size: 1, type: "application/pdf", ext: "PDF" };

  it("uses the PRD's names, unnumbered for a single record", () => {
    const draft = createBlankDraft("draft-names");
    draft.complainants[0].pip = "no";
    assert.deepEqual(
      all(draft).map((x) => x.name),
      [
        "Cheque",
        "Cheque return memo",
        "Legal demand notice",
        "Proof of dispatch of demand notice",
        "Proof of delivery of demand notice (AD card or tracking report)",
        "Proof of debt / liability",
        "ID card",
        "Vakalatnama",
      ],
    );
  });

  it("keeps delivery and proof of debt optional", () => {
    const draft = createBlankDraft("draft-optional");
    assert.equal(
      named(draft, "Proof of delivery of demand notice (AD card or tracking report)")?.required,
      false,
    );
    assert.equal(named(draft, "Proof of debt / liability")?.required, false);
  });

  it("lists the reply only once the accused replied, or while a file is on it", () => {
    const draft = createBlankDraft("draft-reply");
    draft.notices[0].replied = "no";
    assert.equal(named(draft, "Reply to the demand notice"), undefined);
    draft.notices[0].replied = "yes";
    assert.equal(named(draft, "Reply to the demand notice")?.required, false);
    draft.notices[0].replied = "no";
    draft.intake.notices[0].slots.find((s) => s.docType === "notice-reply")!.file = FILE;
    assert.ok(named(draft, "Reply to the demand notice"));
  });

  it("asks for the PoA authorisation only with a PoA", () => {
    const draft = createBlankDraft("draft-poa-auth");
    draft.complainants[0].poa = "no";
    assert.equal(named(draft, "Power of attorney authorisation"), undefined);
    draft.complainants[0].poa = "yes";
    assert.equal(named(draft, "Power of attorney authorisation")?.required, true);
  });

  it("asks for no Vakalatnama from a party in person", () => {
    const draft = createBlankDraft("draft-pip");
    draft.complainants[0].pip = "yes";
    assert.equal(named(draft, "Vakalatnama"), undefined);
    draft.complainants[0].pip = "no";
    assert.equal(named(draft, "Vakalatnama")?.required, true);
  });

  it("numbers a complainant's documents only when there are several", () => {
    const draft = createBlankDraft("draft-two-complainants");
    draft.complainants.push(blankComplainant());
    syncIntakeCounts(draft);
    draft.complainants[1].pip = "yes";
    const names = all(draft).map((x) => x.name);
    assert.ok(names.includes("ID card · Complainant 1"));
    assert.ok(names.includes("ID card · Complainant 2"));
    assert.equal(names.includes("Vakalatnama · Complainant 2"), false);
  });
});
