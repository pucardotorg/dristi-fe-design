import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { affidavitHtml } from "@/components/filing/sections/preview/derive";

import { applyPssPrayer, createBlankDraft, migrateDraft } from "./blank";
import { ADR_SECTION, adrFromCase } from "./case-details-read";
import type { CaseRead } from "./data/cases-api";
import {
  FINAL_RELIEF_TEMPLATE,
  INTERIM_RELIEF_TEMPLATE,
  PSS_FINAL_RELIEF_TEMPLATE,
  PSS_INTERIM_RELIEF_TEMPLATE,
} from "./options";

const paragraphs = (html: string) => html.split("</p>").filter(Boolean);

describe("a PSS Act draft's affidavit (PRY-4)", () => {
  it("swears to the failed transfer under Section 25, not to a cheque", () => {
    const draft = createBlankDraft("d1", null, "pss25");
    // The "thirty days" line is the one for an unpaid notice (PSS PRD §10).
    draft.notices[0].paymentStatus = "none";
    const html = affidavitHtml(draft);
    const facts = paragraphs(html)[1];
    assert.match(facts, /initiated the above electronic funds transfer, through a mandate/);
    assert.match(facts, /within thirty days of the complainant receiving information/);
    assert.match(facts, /Section 25 of the Payment and Settlement Systems Act, 2007/);
    assert.doesNotMatch(html, /cheque|Section 138/i);
  });

  it("keeps the paragraphs the two case types share", () => {
    const pss = paragraphs(affidavitHtml(createBlankDraft("d1", null, "pss25")));
    const s138 = paragraphs(affidavitHtml(createBlankDraft("d2")));
    assert.equal(pss.length, s138.length);
    assert.deepEqual(
      pss.filter((_, i) => i !== 1),
      s138.filter((_, i) => i !== 1),
    );
  });

  it("leaves a Section 138 draft's affidavit as it was", () => {
    assert.match(affidavitHtml(createBlankDraft("d2")), /issued the above cheque/);
  });
});

describe("a PSS Act draft's prayer (PRY-2, PRY-3)", () => {
  it("opens on the PSS Act relief texts", () => {
    const { adr } = createBlankDraft("d1", null, "pss25");
    assert.equal(adr.interimRelief, PSS_INTERIM_RELIEF_TEMPLATE);
    assert.equal(adr.finalRelief, PSS_FINAL_RELIEF_TEMPLATE);
    assert.match(adr.interimRelief, /143A .* read with Section 25\(5\)/);
    assert.match(adr.finalRelief, /\(c\) Upon trial/);
    assert.doesNotMatch(adr.finalRelief, /©|cheque/);
  });

  it("leaves a Section 138 draft's prayer as it was", () => {
    const { adr } = createBlankDraft("d2");
    assert.equal(adr.interimRelief, INTERIM_RELIEF_TEMPLATE);
    assert.equal(adr.finalRelief, FINAL_RELIEF_TEMPLATE);
  });

  it("replaces the Section 138 text an older PSS Act draft still holds untouched", () => {
    const old = createBlankDraft("d1", null, "pss25");
    old.adr.interimRelief = INTERIM_RELIEF_TEMPLATE;
    old.adr.finalRelief = "<p>My own wording</p>";
    const { adr } = migrateDraft(old);
    assert.equal(adr.interimRelief, PSS_INTERIM_RELIEF_TEMPLATE);
    assert.equal(adr.finalRelief, "<p>My own wording</p>");
  });

  it("does so for a prayer read back from a case saved before", () => {
    const draft = createBlankDraft("d1", null, "pss25");
    const read = {
      details: {
        [ADR_SECTION]: {
          adr_preference: "maybe",
          interim_relief: INTERIM_RELIEF_TEMPLATE,
          final_relief: FINAL_RELIEF_TEMPLATE,
        },
      },
    } as unknown as CaseRead;
    adrFromCase(read, draft);
    // The case's answers were read: its ADR preference came across.
    assert.equal(draft.adr.adr, "maybe");
    assert.equal(draft.adr.interimRelief, PSS_INTERIM_RELIEF_TEMPLATE);
    assert.equal(draft.adr.finalRelief, PSS_FINAL_RELIEF_TEMPLATE);
  });

  it("never touches a Section 138 draft", () => {
    const draft = createBlankDraft("d2");
    applyPssPrayer(draft);
    assert.equal(draft.adr.interimRelief, INTERIM_RELIEF_TEMPLATE);
  });
});
