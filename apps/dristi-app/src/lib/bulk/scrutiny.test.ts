import assert from "node:assert/strict";
import { test } from "node:test";

import type { ApiBatchRequest, ApiCase } from "./contract";
import type { StoredFileRef } from "@/lib/filing/types";

import { attachToSlot } from "./actions.server";
import { buildBatch } from "./intake";
import { caseFlags, caseStage, openFlags } from "./scrutiny";
import { toLongDate } from "@/lib/filing/format";
import { limitationView } from "@/lib/filing/selectors";
import type { Batch } from "./types";

const iso = (daysAgo: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
};

function goodCase(reference: string, over: Partial<ApiCase> = {}): ApiCase {
  return {
    reference,
    accused: [
      {
        type: "individual",
        name: "Bhavesh N. Thakkar",
        mobile: "9824000001",
        addresses: [
          { line1: "22, Swastik Society, Navrangpura", city: "Ahmedabad", pin: "380009" },
        ],
      },
    ],
    cheques: [
      {
        number: "123456",
        date: iso(60),
        amount: "125000",
        ifsc: "SBIN0060421",
        accountNumber: "32104567890",
        presentedOn: iso(50),
        returnedOn: iso(47),
        returnReason: "funds-insufficient",
      },
    ],
    notices: [
      {
        natureOfDebt: "loan",
        dispatchedOn: iso(40),
        mode: "rpad",
        delivered: true,
        deliveredOn: iso(30),
        replied: false,
        payment: { status: "none" },
      },
    ],
    jurisdiction: { depositedInOwnAccount: true, complainantBranchIfsc: "HDFC0000060" },
    ...over,
  };
}

const request = (cases: ApiCase[]): ApiBatchRequest => ({
  source: { system: "Test" },
  complainant: {
    type: "institution",
    institutionType: "public-limited",
    name: "Tata Capital Ltd",
    cinPan: "U65990MH1991PLC000000",
    address: { line1: "Peninsula Business Park", city: "Mumbai", pin: "400013" },
    representative: {
      name: "Rajesh K. Patel",
      designation: "Chief Manager, Legal",
      age: "48",
      mobile: "9825011420",
      address: { line1: "Regional Office, C G Road", city: "Ahmedabad", pin: "380009" },
    },
  },
  advocates: [{ barNumber: "G/831/2011" }],
  cases,
});

async function batchOf(cases: ApiCase[]): Promise<Batch> {
  const b = await buildBatch(request(cases), { kind: "api", system: "Test" }, async () => null);
  return { ...b, number: "BLK-TEST-0001" };
}

test("a complete case is held only for its documents, which the API did not send", async () => {
  const batch = await batchOf([goodCase("A-1")]);
  const flags = caseFlags(batch.cases[0]);
  assert.ok(flags.length > 0);
  assert.ok(
    flags.every((f) => f.section === "documents" && f.level === "hold"),
    JSON.stringify(flags.map((f) => f.field)),
  );
  assert.equal(caseStage(batch.cases[0], flags), "held");
});

test("rules name the field and the level", async () => {
  const batch = await batchOf([
    goodCase("B-1", {
      accused: [
        {
          type: "individual",
          name: "Kiran Parmar",
          mobile: "98250 1234",
          addresses: [{ line1: "x", city: "Ahmedabad", pin: "380009" }],
        },
      ],
    }),
  ]);
  const by = (field: string) => caseFlags(batch.cases[0]).filter((f) => f.field === field);
  assert.equal(by("ACC-6")[0]?.level, "hold");
});

test("any listed return reason passes: payment stopped raises nothing", async () => {
  const batch = await batchOf([
    goodCase("C-1", {
      cheques: [{ ...goodCase("x").cheques[0], returnReason: "payment-stopped" }],
    }),
  ]);
  assert.ok(!caseFlags(batch.cases[0]).some((f) => f.field === "CHQ-10"));
});

test("a blurry scan is a check on Documents, and skipping it clears it", async () => {
  const batch = await batchOf([goodCase("C-2")]);
  const bc = batch.cases[0];
  const slot = bc.draft.intake.cheques[0].slots[0];
  attachToSlot(
    bc,
    slot.key,
    { id: "f1", name: "memo.png", type: "image/png", size: 10 } as StoredFileRef,
    true,
  );
  const soft = caseFlags(bc).find((f) => f.rule === "dcm-poor");
  assert.equal(soft?.level, "soft");
  assert.equal(soft?.section, "documents");
  bc.skipped.push(soft!.id);
  assert.ok(!openFlags(bc).some((f) => f.id === soft!.id));
});

test("a list value the court does not know is held, never guessed", async () => {
  const batch = await batchOf([
    goodCase("D-1", {
      cheques: [{ ...goodCase("x").cheques[0], returnReason: "01 - Funds Insufficient" }],
    }),
  ]);
  const f = caseFlags(batch.cases[0]).find((x) => x.rule === "chq-10-list");
  assert.equal(f?.level, "hold");
  assert.match(f!.message, /01 - Funds Insufficient/);
});

test("a missing or malformed drawer account number holds the case, with the field to fix (CHQ-7a)", async () => {
  const cheque = goodCase("x").cheques[0];
  const batch = await batchOf([
    goodCase("F-1", { cheques: [{ ...cheque, accountNumber: undefined }] }),
    goodCase("F-2", { cheques: [{ ...cheque, accountNumber: "12345" }] }),
    goodCase("F-3", { cheques: [{ ...cheque, accountNumber: "3210 4567 890" }] }),
  ]);
  const [missing, short, spaced] = batch.cases.map((bc) =>
    caseFlags(bc).find((f) => f.rule === "chq-7a"),
  );
  assert.equal(missing?.level, "hold");
  assert.equal(missing?.fix?.kind, "text");
  assert.match(short?.message ?? "", /12345/);
  assert.equal(spaced, undefined);
});

test("an 'other' debt without its description holds the case, with the field to fix (LDN-1a)", async () => {
  const notice = goodCase("x").notices[0];
  const batch = await batchOf([
    goodCase("H-1", { notices: [{ ...notice, natureOfDebt: "other" }] }),
    goodCase("H-2", { notices: [{ ...notice, natureOfDebt: "other", natureOfDebtOther: "  " }] }),
    goodCase("H-3", {
      notices: [{ ...notice, natureOfDebt: "other", natureOfDebtOther: "Unpaid rent" }],
    }),
    goodCase("H-4", { notices: [{ ...notice, natureOfDebtOther: "Unpaid rent" }] }),
  ]);
  const [missing, blank, described, notOther] = batch.cases.map((bc) =>
    caseFlags(bc).find((f) => f.rule === "ldn-1a"),
  );
  assert.equal(missing?.level, "hold");
  assert.equal(missing?.fix?.kind, "text");
  assert.equal(
    missing?.fix && "path" in missing.fix ? missing.fix.path : "",
    "notices.0.natureDebtOther",
  );
  assert.equal(blank?.level, "hold");
  assert.equal(described, undefined);
  assert.equal(notOther, undefined);
  const [, , ok] = batch.cases;
  assert.equal(ok.draft.notices[0].natureDebtOther, "Unpaid rent");
});

test("a late case needs a reason for condonation; a notice in transit holds the case", async () => {
  const late = goodCase("E-1", {
    cheques: [
      { ...goodCase("x").cheques[0], date: iso(140), presentedOn: iso(130), returnedOn: iso(125) },
    ],
    notices: [{ ...goodCase("x").notices[0], dispatchedOn: iso(110), deliveredOn: iso(100) }],
  });
  const transit = goodCase("E-2", {
    notices: [{ ...goodCase("x").notices[0], delivered: null, deliveredOn: undefined }],
  });
  const batch = await batchOf([late, transit]);
  const [a, b] = batch.cases.map((bc) => caseFlags(bc));
  assert.ok(a.some((f) => f.field === "JUR-12" && f.level === "hold"));
  // What is wrong, then what to do, with the day count computed.
  const over = a.find((f) => f.field === "JUR-12")!;
  assert.match(
    over.message,
    /^\d+ days? past the one-month limit\. Add a reason for condonation of delay\.$/,
  );
  assert.ok(b.some((f) => f.field === "LDN-5" && f.level === "hold"));
});

test("derived values are never taken from the sender", async () => {
  const batch = await batchOf([goodCase("G-1")]);
  const j = batch.cases[0].draft.jurisdiction;
  assert.equal(j.causeDate, "");
  assert.equal(j.filingDate, "");
});

test("every hold that a filer can correct carries its fix inline, documents as upload slots", async () => {
  const batch = await batchOf([
    goodCase("H-1", {
      accused: [
        {
          type: "institution",
          name: "Navkar Foods Pvt Ltd",
          institutionType: "private-limited",
          mobile: "98250 1234",
          addresses: [{ line1: "x", city: "Ahmedabad", pin: "38001" }],
        },
      ],
      notices: [{ ...goodCase("x").notices[0], delivered: null, deliveredOn: undefined }],
      cheques: [{ ...goodCase("x").cheques[0], ifsc: "HDFC00521", returnReason: "Funds Insuff." }],
    }),
  ]);
  batch.cases[0].draft.advocates[0].name = "";
  const holds = caseFlags(batch.cases[0]).filter((f) => f.level === "hold");
  // Waiting for a date, or a duplicate cheque, has nothing to correct in place.
  const exempt = /^(jur-9-early|chq-dup|section-)/;
  const bare = holds.filter((f) => !exempt.test(f.rule) && (!f.fix || f.fix.kind === "documents"));
  assert.deepEqual(
    bare.map((f) => f.rule),
    [],
  );
  assert.ok(holds.some((f) => f.fix?.kind === "upload"));
  for (const rule of [
    "acc-14",
    "ldn-5",
    "adv-3",
    "acc-6-format",
    "acc-8-pin",
    "chq-5",
    "chq-10-list",
  ]) {
    assert.ok(
      holds.some((f) => f.rule === rule && f.fix),
      `${rule} has a fix`,
    );
  }
});

test("a deposit or a reply the sender does not state holds the case, with the question left empty", async () => {
  const base = goodCase("U-1");
  const batch = await batchOf([
    goodCase("U-1", {
      notices: [{ ...base.notices[0], replied: null }],
      jurisdiction: { depositedInOwnAccount: null, complainantBranchIfsc: "HDFC0000060" },
    }),
    goodCase("U-2"),
  ]);
  const [unstated, stated] = batch.cases;
  assert.deepEqual(unstated.unstated?.sort(), ["jurisdiction.deposited", "notices.0.replied"]);
  const holds = caseFlags(unstated)
    .filter((f) => f.level === "hold")
    .map((f) => f.field);
  assert.ok(holds.includes("JUR-1"));
  assert.ok(holds.includes("LDN-9"));
  assert.ok(!caseFlags(stated).some((f) => f.field === "JUR-1" || f.field === "LDN-9"));
});

test("a format's unwritten blanks hold a case under To check, and only the case without its own text", async () => {
  const req = request([
    goodCase("D-1"),
    goodCase("D-2", { otherDetails: "The parties are cousins." }),
  ]);
  req.detailsFormat = {
    id: "f1",
    html: "<p>The Accused, [Accused Name]. [Describe how the Complainant and the Accused know each other]</p>",
  };
  const b = await buildBatch(req, { kind: "api", system: "Test" }, async () => null);
  const blanks = (i: number) => caseFlags(b.cases[i]).filter((f) => f.rule === "pry-1-blanks");
  assert.equal(blanks(0).length, 1);
  assert.equal(blanks(0)[0].level, "soft");
  assert.equal(blanks(0)[0].message, "1 bracketed part to write.");
  assert.equal(blanks(1).length, 0);
});

test("a case served under 15 days ago is too early, and says the day it can be filed", async () => {
  const early = goodCase("F-1", {
    cheques: [
      { ...goodCase("x").cheques[0], date: iso(30), presentedOn: iso(25), returnedOn: iso(22) },
    ],
    notices: [{ ...goodCase("x").notices[0], dispatchedOn: iso(10), deliveredOn: iso(5) }],
  });
  const batch = await batchOf([early]);
  const flag = caseFlags(batch.cases[0]).find((f) => f.rule === "jur-9-early");
  assert.ok(flag, "held as too early");
  const cause = limitationView(batch.cases[0].draft).causeDate;
  assert.equal(
    flag!.message,
    `Too early to file. It can be filed from ${toLongDate(cause)}, when the cause of action arises.`,
  );
});
