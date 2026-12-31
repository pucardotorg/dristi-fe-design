import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiError, createApiClient } from "@/lib/api";

import {
  caseDocumentType,
  caseFilingErrorMessage,
  documentPatch,
  isCaseNotYetSaved,
  toBankBranch,
  toConfigBoolean,
} from "./data/cases-api";
import { createCaseFilingApi } from "./data/http";

const META = {
  timestamp: "2026-10-27T10:00:00+05:30",
  app_version: "abc",
  spec_version: "1.0",
};

type Call = { url: string; method: string; body: unknown; raw: unknown };

/** The case-filing API over the real API client, answered by `respond`. */
function setup(respond: (call: Call) => Response) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = {
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      raw: init?.body,
    };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  const client = createApiClient({
    baseUrl: "/api/v1",
    fetchImpl,
    getCsrfToken: () => "tok",
  });
  return { cases: createCaseFilingApi(client), calls };
}

const httpError = (status: number, codes: string[]) =>
  new ApiError({ kind: "http", status, message: "x", codes });

describe("caseDocumentType", () => {
  it("maps each upload slot to the backend's document type", () => {
    assert.equal(caseDocumentType("cheque-front"), "BOUNCED_CHEQUE");
    assert.equal(caseDocumentType("delivery-proof"), "PROOF_OF_DELIVERY_OF_DEMAND_NOTICE");
    assert.equal(caseDocumentType("poa"), "POA_DOCUMENT");
    assert.equal(caseDocumentType("other"), "OTHER_SUPPORTING_DOCUMENT");
    assert.equal(caseDocumentType("id-proof"), "IDENTITY_PROOF");
    assert.equal(caseDocumentType("supporting"), "PROOF_OF_TRANSACTION");
  });
});

describe("startDraft", () => {
  it("opens a cheque bounce draft and returns its session id as the case id", async () => {
    const { cases, calls } = setup(() =>
      Response.json(
        { draft_session_id: "c0ffee", case_type: "CHEQUE_BOUNCE", meta: META },
        { status: 201 },
      ),
    );
    assert.deepEqual(await cases.startDraft(), { caseId: "c0ffee" });
    assert.equal(calls[0].url, "/api/v1/cases");
    assert.equal(calls[0].method, "POST");
    assert.deepEqual(calls[0].body, { case_type: "CHEQUE_BOUNCE" });
  });

  it("refuses a response without a draft session id", async () => {
    const { cases } = setup(() => Response.json({ meta: META }, { status: 201 }));
    await assert.rejects(cases.startDraft());
  });
});

describe("uploadDocument", () => {
  it("posts the file and its type as multipart to the case", async () => {
    const { cases, calls } = setup(() =>
      Response.json(
        {
          case_id: "c0ffee",
          case_document_id: "doc-1",
          document_id: "file-1",
          document_type: "BOUNCED_CHEQUE",
          meta: META,
        },
        { status: 201 },
      ),
    );
    const saved = await cases.uploadDocument(
      "c0ffee",
      new Blob(["%PDF"], { type: "application/pdf" }),
      "cheque.pdf",
      "BOUNCED_CHEQUE",
    );
    assert.deepEqual(saved, {
      caseId: "c0ffee",
      caseDocumentId: "doc-1",
      documentType: "BOUNCED_CHEQUE",
    });
    assert.equal(calls[0].url, "/api/v1/cases/c0ffee/case-documents");
    assert.ok(calls[0].raw instanceof FormData);
    const form = calls[0].raw as FormData;
    assert.equal(form.get("document_type"), "BOUNCED_CHEQUE");
    assert.equal((form.get("file") as File).name, "cheque.pdf");
    assert.equal(form.has("is_digital"), false);
    assert.equal(form.has("display_name"), false);
  });

  it("sends whether the file is digital and the filer's name for it", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ case_id: "c", case_document_id: "d", meta: META }, { status: 201 }),
    );
    await cases.uploadDocument("c", new Blob(["x"]), "x.pdf", "OTHER_SUPPORTING_DOCUMENT", {
      isDigital: false,
      displayName: "  Bank statement ",
    });
    const form = calls[0].raw as FormData;
    assert.equal(form.get("is_digital"), "false");
    assert.equal(form.get("display_name"), "Bank statement");
  });

  it("leaves out a blank name", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ case_id: "c", case_document_id: "d", meta: META }, { status: 201 }),
    );
    await cases.uploadDocument("c", new Blob(["x"]), "x.pdf", "OTHER_SUPPORTING_DOCUMENT", {
      displayName: "   ",
    });
    assert.equal((calls[0].raw as FormData).has("display_name"), false);
  });

  it("encodes the case id in the path", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ case_id: "a/b", case_document_id: "d", meta: META }, { status: 201 }),
    );
    await cases.uploadDocument("a/b", new Blob(["x"]), "x.pdf", "RETURN_MEMO");
    assert.equal(calls[0].url, "/api/v1/cases/a%2Fb/case-documents");
  });
});

describe("document links", () => {
  it("uploads a complainant's document already linked to them", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ case_id: "c", case_document_id: "d", meta: META }, { status: 201 }),
    );
    await cases.uploadDocument("c", new Blob(["x"]), "id.pdf", "IDENTITY_PROOF", {
      caseParticipantId: "p-1",
    });
    assert.equal((calls[0].raw as FormData).get("case_participant_id"), "p-1");
  });

  it("patches a saved document's link and details", async () => {
    const { cases, calls } = setup(() => Response.json({ meta: META }));
    await cases.updateDocument("c1", "doc/1", { case_participant_id: "p-1" });
    assert.equal(calls[0].url, "/api/v1/cases/c1/case-documents/doc%2F1");
    assert.equal(calls[0].method, "PATCH");
    assert.deepEqual(calls[0].body, { case_participant_id: "p-1" });
  });

  it("builds a patch of only what changed, clearing a blank name", () => {
    assert.deepEqual(documentPatch({ isDigital: true }), { is_digital: true });
    assert.deepEqual(documentPatch({ displayName: "  " }), { display_name: null });
    assert.deepEqual(documentPatch({ displayName: " Ledger " }), { display_name: "Ledger" });
    assert.deepEqual(documentPatch({ caseParticipantId: undefined }), {
      case_participant_id: null,
    });
  });

  it("uploads a notice paper already linked to its notice's evidence", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ case_id: "c", case_document_id: "d", meta: META }, { status: 201 }),
    );
    await cases.uploadDocument(
      "c",
      new Blob(["x"]),
      "ad.pdf",
      "PROOF_OF_DELIVERY_OF_DEMAND_NOTICE",
      {
        caseEvidenceId: "ev-1",
      },
    );
    assert.equal((calls[0].raw as FormData).get("case_evidence_id"), "ev-1");
  });

  it("leaves case_evidence_id off an upload with no notice", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ case_id: "c", case_document_id: "d", meta: META }, { status: 201 }),
    );
    await cases.uploadDocument("c", new Blob(["x"]), "chq.pdf", "BOUNCED_CHEQUE");
    assert.equal((calls[0].raw as FormData).has("case_evidence_id"), false);
  });

  it("patches a notice paper's link, and null removes it", () => {
    assert.deepEqual(documentPatch({ caseEvidenceId: "ev-1" }), { case_evidence_id: "ev-1" });
    assert.deepEqual(documentPatch({ caseEvidenceId: undefined }), { case_evidence_id: null });
  });
});

describe("findBankBranch", () => {
  it("asks for an active bank location by its IFSC, uppercased", async () => {
    const { cases, calls } = setup(() =>
      Response.json({
        code: "AUBL0002670",
        name: "AU Small Finance Bank - M G ROAD KOCHI",
        additional_attributes: { address: "MG ROAD, KOCHI" },
        meta: META,
      }),
    );
    const branch = await cases.findBankBranch(" aubl0002670 ");
    assert.equal(
      calls[0].url,
      "/api/v1/locations/code/AUBL0002670?location_type=bank&is_active=true",
    );
    assert.deepEqual(branch, {
      ifsc: "AUBL0002670",
      bank: "AU Small Finance Bank",
      branch: "M G ROAD KOCHI",
      address: "MG ROAD, KOCHI",
    });
  });

  it("finds nothing for a code that is not a known, open branch", async () => {
    const { cases } = setup(() =>
      Response.json(
        { errors: [{ code: "E00404", message: "Not found." }], meta: META },
        { status: 404 },
      ),
    );
    assert.equal(await cases.findBankBranch("SBIN0000000"), null);
  });
});

describe("findPinArea", () => {
  const chain = [
    { code: "IN", name: "India", location_type: "country" },
    { code: "IN_KERALA", name: "Kerala", location_type: "state" },
    { code: "IN_KERALA_ERNAKULAM", name: "Ernakulam", location_type: "district" },
  ];
  const failure = (status: number) => () =>
    Response.json(
      { errors: [{ code: `E00${status}`, message: "Failed." }], meta: META },
      { status },
    );

  it("reads the district and state from the pincode's ancestors", async () => {
    const { cases, calls } = setup(() => Response.json({ data: chain, meta: META }));
    assert.deepEqual(await cases.findPinArea("682 001"), {
      district: "Ernakulam",
      state: "Kerala",
    });
    assert.equal(calls[0].url, "/api/v1/locations/code/PIN_682001/ancestors?is_active=true");
  });

  it("is null for an unknown pincode, and asks nothing for an incomplete one", async () => {
    const { cases, calls } = setup(failure(404));
    assert.equal(await cases.findPinArea("999999"), null);
    assert.equal(await cases.findPinArea("6820"), null);
    assert.equal(calls.length, 1);
  });

  it("passes on a failure that is not a missing pincode", async () => {
    const { cases } = setup(failure(503));
    await assert.rejects(cases.findPinArea("682001"));
  });
});

describe("listPoliceStations", () => {
  const notFound = () =>
    Response.json(
      { errors: [{ code: "E00404", message: "Not found." }], meta: META },
      { status: 404 },
    );

  it("finds the pincode's district, then lists its active stations by name", async () => {
    const { cases, calls } = setup((call) => {
      if (call.url.includes("/ancestors")) {
        return Response.json({
          data: [
            { code: "IN", name: "India", location_type: "country" },
            { code: "IN_KL", name: "Kerala", location_type: "state" },
            { code: "IN_KL_TSR", name: "Thrissur", location_type: "district" },
          ],
          meta: META,
        });
      }
      return Response.json({
        count: 3,
        next: null,
        previous: null,
        results: [
          { code: "15996003", name: "VIYYUR ", location_type: "police_station" },
          { code: "15996001", name: "THRISSUR EAST", location_type: "police_station" },
          { code: "15996004", name: "VIYYUR", location_type: "police_station" },
        ],
        meta: META,
      });
    });
    const stations = await cases.listPoliceStations(" 680 001 ");
    assert.equal(calls[0].url, "/api/v1/locations/code/PIN_680001/ancestors?is_active=true");
    assert.equal(
      calls[1].url,
      "/api/v1/locations?parent_code=IN_KL_TSR&location_type=police_station&is_active=true&page_size=100&page=1",
    );
    assert.deepEqual(stations, ["THRISSUR EAST", "VIYYUR"]);
  });

  it("reads every page of a large district", async () => {
    const { cases, calls } = setup((call) => {
      if (call.url.includes("/ancestors")) {
        return Response.json({
          data: [{ code: "IN_KL_KZD", location_type: "district" }],
          meta: META,
        });
      }
      const first = call.url.includes("page=1");
      return Response.json({
        count: 2,
        next: first ? "/api/v1/locations?page=2" : null,
        previous: null,
        results: [{ name: first ? "KOZHIKODE TOWN" : "FEROKE" }],
        meta: META,
      });
    });
    assert.deepEqual(await cases.listPoliceStations("673001"), ["FEROKE", "KOZHIKODE TOWN"]);
    assert.equal(calls.length, 3);
  });

  it("suggests nothing for an unknown pincode, and asks nothing for an incomplete one", async () => {
    const { cases, calls } = setup(notFound);
    assert.deepEqual(await cases.listPoliceStations("999999"), []);
    assert.deepEqual(await cases.listPoliceStations("6800"), []);
    assert.equal(calls.length, 1);
  });

  it("passes on a failure that is not a missing pincode", async () => {
    const { cases } = setup(() => new Response("", { status: 503 }));
    await assert.rejects(cases.listPoliceStations("680001"));
  });
});

describe("listAllPoliceStations", () => {
  it("lists every active station, page by page, by name", async () => {
    const { cases, calls } = setup((call) => {
      const first = call.url.includes("page=1");
      return Response.json({
        count: 3,
        next: first ? "/api/v1/locations?page=2" : null,
        previous: null,
        results: first
          ? [{ name: "SECTOR 17" }, { name: "MANIMAJRA" }]
          : [{ name: "CHANDIMANDIR" }, { name: "SECTOR 17" }],
        meta: META,
      });
    });
    assert.deepEqual(await cases.listAllPoliceStations(), [
      "CHANDIMANDIR",
      "MANIMAJRA",
      "SECTOR 17",
    ]);
    assert.equal(
      calls[0].url,
      "/api/v1/locations?location_type=police_station&is_active=true&page_size=100&page=1",
    );
    assert.equal(calls.length, 2);
  });

  it("passes on a failure", async () => {
    const { cases } = setup(() => new Response("", { status: 503 }));
    await assert.rejects(cases.listAllPoliceStations());
  });
});

describe("getDropDowns", () => {
  it("asks for each drop-down by its set and key, and leaves out one not listed", async () => {
    const { cases, calls } = setup((call) => {
      if (call.url.endsWith("/efiling_cheque_bounce/return_reason_drop_down")) {
        return Response.json({
          config_set: "efiling_cheque_bounce",
          config_key: "return_reason_drop_down",
          value_type: "json",
          config_value: '{"ACCOUNT_CLOSED": "Account closed"}',
          meta: META,
        });
      }
      return Response.json(
        { errors: [{ code: "E00404", message: "Not found." }], meta: META },
        { status: 404 },
      );
    });
    const lists = await cases.getDropDowns();
    assert.deepEqual(lists, {
      returnReason: [{ code: "ACCOUNT_CLOSED", label: "Account closed" }],
    });
    assert.equal(calls.length, 6);
    assert.ok(
      calls.some((c) => c.url === "/api/v1/public-configuration/efiling/entity_type_drop_down"),
    );
  });
});

describe("getFilingSettings", () => {
  it("reads the natively digital switch from public configuration", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ value_type: "boolean", config_value: "true", meta: META }),
    );
    assert.deepEqual(await cases.getFilingSettings(), {
      nativelyDigital: true,
      paperSigningConfirmation: true,
    });
    assert.deepEqual(calls.map((call) => call.url).sort(), [
      "/api/v1/public-configuration/ui_efiling/natively_digital_document_submission_on",
      "/api/v1/public-configuration/ui_efiling/paper_signing_confirmation_on",
    ]);
  });

  it("reads a switch with no row as off", async () => {
    const { cases } = setup(() =>
      Response.json(
        { errors: [{ code: "E00404", message: "Not found." }], meta: META },
        { status: 404 },
      ),
    );
    assert.deepEqual(await cases.getFilingSettings(), {
      nativelyDigital: false,
      paperSigningConfirmation: false,
    });
  });

  it("keeps one switch when the other cannot be read", async () => {
    const { cases } = setup((call) =>
      call.url.endsWith("/paper_signing_confirmation_on")
        ? Response.json(
            { errors: [{ code: "E00500", message: "Server error." }], meta: META },
            { status: 500 },
          )
        : Response.json({ value_type: "boolean", config_value: "true", meta: META }),
    );
    assert.deepEqual(await cases.getFilingSettings(), {
      nativelyDigital: true,
      paperSigningConfirmation: false,
    });
  });

  it("fails when neither switch can be read, so the caller tries again", async () => {
    const { cases } = setup(() =>
      Response.json(
        { errors: [{ code: "E00500", message: "Server error." }], meta: META },
        { status: 500 },
      ),
    );
    await assert.rejects(cases.getFilingSettings());
  });
});

describe("toConfigBoolean", () => {
  it("is on only for a boolean entry that says so", () => {
    assert.equal(toConfigBoolean({ value_type: "boolean", config_value: "true" }), true);
    assert.equal(toConfigBoolean({ value_type: "boolean", config_value: " On " }), true);
    assert.equal(toConfigBoolean({ value_type: "boolean", config_value: "false" }), false);
    assert.equal(toConfigBoolean({ value_type: "string", config_value: "true" }), false);
    assert.equal(toConfigBoolean(null), false);
  });
});

describe("toBankBranch", () => {
  it("splits the name at the first separator: a branch may hold one, a bank does not", () => {
    const branch = toBankBranch({ code: "X", name: "Bank - Main Road - East" });
    assert.equal(branch?.bank, "Bank");
    assert.equal(branch?.branch, "Main Road - East");
    assert.equal(branch?.address, null);
  });

  it("reads a name with no separator as the bank, and refuses a body that is not a bank", () => {
    assert.deepEqual(toBankBranch({ code: "X", name: "Some Bank" }), {
      ifsc: "X",
      bank: "Some Bank",
      branch: "",
      address: null,
    });
    assert.equal(toBankBranch({ name: "No code" }), null);
  });
});

describe("deleteDocument", () => {
  it("deletes the case document under its case", async () => {
    const { cases, calls } = setup(() => new Response(null, { status: 204 }));
    await cases.deleteDocument("c1", "doc-1");
    assert.equal(calls[0].url, "/api/v1/cases/c1/case-documents/doc-1");
    assert.equal(calls[0].method, "DELETE");
  });
});

describe("parties", () => {
  const party = {
    person: { name: "Asha" },
    addresses: [{ line1: "12 MG Road" }],
    is_party_in_person: false,
    additional_details: {},
  };

  it("adds a complainant or an accused on the role's own path", async () => {
    const { cases, calls } = setup(() =>
      Response.json(
        { case_participant_id: "p1", institution_id: "i1", role: "ACCUSED", meta: META },
        { status: 201 },
      ),
    );
    assert.deepEqual(await cases.addParty("c0ffee", "accused", party), {
      participantId: "p1",
      institutionId: "i1",
    });
    assert.equal(calls[0].url, "/api/v1/cases/c0ffee/accused");
    assert.equal(calls[0].method, "POST");
    assert.deepEqual(calls[0].body, party);
  });

  it("refuses a response without a participant id", async () => {
    const { cases } = setup(() => Response.json({ meta: META }, { status: 201 }));
    await assert.rejects(cases.addParty("c0ffee", "complainants", party));
  });

  it("patches and removes a participant by its own id", async () => {
    const { cases, calls } = setup((call) =>
      call.method === "DELETE"
        ? new Response(null, { status: 204 })
        : Response.json({ case_participant_id: "p1", meta: META }),
    );
    await cases.updateParticipant("c1", "p1", {
      name_at_filing: "Asha",
      gender_at_filing: null,
      age_at_filing: null,
      mobile_numbers: [],
      addresses: [],
      is_party_in_person: false,
      additional_details: {},
    });
    await cases.removeParticipant("c1", "p1");
    assert.equal(calls[0].url, "/api/v1/cases/c1/case-participants/p1");
    assert.equal(calls[0].method, "PATCH");
    assert.equal(calls[1].url, "/api/v1/cases/c1/case-participants/p1");
    assert.equal(calls[1].method, "DELETE");
  });
});

describe("advocates", () => {
  it("searches approved advocates and reads the page of results", async () => {
    const { cases, calls } = setup(() =>
      Response.json({
        count: 1,
        next: null,
        previous: null,
        results: [{ id: "adv-1", name: "Anitha R", bar_registration_id: "K/0421/2004" }],
        meta: META,
      }),
    );
    assert.deepEqual(await cases.searchAdvocates(" K/04 "), [
      { id: "adv-1", name: "Anitha R", barNumber: "K/0421/2004" },
    ]);
    assert.equal(calls[0].url, "/api/v1/advocates?search=K%2F04");
  });

  it("does not search on fewer than two characters", async () => {
    const { cases, calls } = setup(() => Response.json({ results: [], meta: META }));
    assert.deepEqual(await cases.searchAdvocates(" o "), []);
    assert.equal(calls.length, 0);
  });

  it("searches on two characters, for a short name", async () => {
    const { cases, calls } = setup(() => Response.json({ results: [], meta: META }));
    await cases.searchAdvocates("om");
    assert.equal(calls[0].url, "/api/v1/advocates?search=om");
  });

  it("adds one advocate for several clients and returns the representations", async () => {
    const { cases, calls } = setup(() =>
      Response.json(
        { representation_ids: ["r1", "r2"], advocate_id: "adv-1", meta: META },
        { status: 201 },
      ),
    );
    assert.deepEqual(await cases.addAdvocate("c0ffee", "adv-1", ["p1", "p2"]), ["r1", "r2"]);
    assert.equal(calls[0].url, "/api/v1/cases/c0ffee/advocates");
    assert.deepEqual(calls[0].body, {
      advocate_id: "adv-1",
      client_participant_ids: ["p1", "p2"],
    });
  });

  it("ends a representation under its case", async () => {
    const { cases, calls } = setup(() => new Response(null, { status: 204 }));
    await cases.endRepresentation("c1", "r1");
    assert.equal(calls[0].url, "/api/v1/cases/c1/representations/r1");
    assert.equal(calls[0].method, "DELETE");
  });
});

describe("PoA holders", () => {
  it("adds a holder for the parties they act for and returns the mandates", async () => {
    const { cases, calls } = setup(() =>
      Response.json(
        {
          case_participant_id: "h1",
          poa_mandate_ids: ["m1"],
          role: "POA_HOLDER",
          meta: META,
        },
        { status: 201 },
      ),
    );
    const holder = {
      person: { name: "Suresh Patel" },
      address: { line1: "12 MG Road" },
      represented_participant_ids: ["p1"],
      additional_details: {},
    };
    assert.deepEqual(await cases.addPoaHolder("c0ffee", holder), {
      participantId: "h1",
      mandateIds: ["m1"],
    });
    assert.equal(calls[0].url, "/api/v1/cases/c0ffee/poa-holders");
    assert.deepEqual(calls[0].body, holder);
  });

  it("revokes a mandate under its case", async () => {
    const { cases, calls } = setup(() => new Response(null, { status: 204 }));
    await cases.revokePoaMandate("c1", "m1");
    assert.equal(calls[0].url, "/api/v1/cases/c1/poa-mandates/m1");
    assert.equal(calls[0].method, "DELETE");
  });
});

describe("listCases", () => {
  const page = () =>
    Response.json({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          case_id: "case-1",
          case_type: "CHEQUE_BOUNCE",
          status: "PENDING_SIGN",
          party_title: "Asha Menon vs Ravi Kumar",
          cause_of_action_date: null,
          created_at: "2026-10-02T10:00:00Z",
          updated_at: "2026-10-03T10:00:00Z",
          filed_at: null,
          my_role: "ADVOCATE",
          filing_side: true,
          signatures_done: 0,
          signatures_total: 2,
          my_signature_owed: false,
          amount_due: null,
        },
      ],
      meta: META,
    });

  it("asks for the caller's own filings by default", async () => {
    const { cases, calls } = setup(page);
    await cases.listCases(["DRAFT_IN_PROGRESS"]);
    assert.equal(calls[0].url, "/api/v1/cases?created_by=me&status=DRAFT_IN_PROGRESS&page=1");
  });

  it("asks for every case the caller is involved in, with their part on each", async () => {
    const { cases, calls } = setup(page);
    const [row] = await cases.listCases(["PENDING_SIGN", "PENDING_PAYMENT"], undefined, "involved");
    assert.equal(calls[0].url, "/api/v1/cases?status=PENDING_SIGN%2CPENDING_PAYMENT&page=1");
    assert.equal(row.myRole, "ADVOCATE");
    assert.equal(row.signaturesTotal, 2);
  });
});

describe("caseFilingErrorMessage", () => {
  it("names a submitted case before anything else", () => {
    assert.match(caseFilingErrorMessage(httpError(409, ["E07001"])), /submitted/);
  });

  it("says a document type is not accepted", () => {
    assert.match(caseFilingErrorMessage(httpError(400, ["E07002"])), /doesn't accept/);
  });

  it("says a witness is already on this side by its current code", () => {
    assert.match(caseFilingErrorMessage(httpError(409, ["E07033"])), /already a witness/);
    assert.doesNotMatch(caseFilingErrorMessage(httpError(409, ["E07017"])), /already a witness/);
  });

  it("explains a notice paper that couldn't be linked to its notice", () => {
    assert.match(caseFilingErrorMessage(httpError(400, ["E07032"])), /no longer on the case/);
    for (const code of ["E07030", "E07031"]) {
      assert.match(caseFilingErrorMessage(httpError(400, [code])), /attached to its demand notice/);
    }
  });

  it("reads 404 as an expired or missing draft", () => {
    assert.match(caseFilingErrorMessage(httpError(404, [])), /no longer on the court's server/);
  });

  it("names the 15 MB limit the upload screens check for a file too large", () => {
    assert.match(caseFilingErrorMessage(httpError(413, [])), /up to 15 MB/);
  });

  it("reads 401 and 403 as an ended session", () => {
    assert.match(caseFilingErrorMessage(httpError(401, [])), /Sign in again/);
    assert.match(caseFilingErrorMessage(httpError(403, [])), /Sign in again/);
  });

  it("reports no connection for network failures and timeouts", () => {
    const offline = new ApiError({ kind: "network", message: "x" });
    assert.match(caseFilingErrorMessage(offline), /couldn't reach/);
  });

  it("uses the backend's message for the file otherwise", () => {
    const refused = new ApiError({
      kind: "http",
      status: 400,
      message: "Bad request",
      fieldErrors: { file: ["Upload a PDF, JPEG or PNG."] },
    });
    assert.equal(caseFilingErrorMessage(refused), "Upload a PDF, JPEG or PNG.");
  });
});

describe("isCaseNotYetSaved", () => {
  it("is true for a 404: the case has nothing saved on it yet", () => {
    assert.equal(isCaseNotYetSaved(httpError(404, [])), true);
  });

  it("is false for other HTTP errors, which are real read failures", () => {
    assert.equal(isCaseNotYetSaved(httpError(500, [])), false);
    assert.equal(isCaseNotYetSaved(httpError(403, [])), false);
  });

  it("is false for a network failure, timeout or aborted read", () => {
    assert.equal(isCaseNotYetSaved(new ApiError({ kind: "network", message: "x" })), false);
    assert.equal(isCaseNotYetSaved(new ApiError({ kind: "timeout", message: "x" })), false);
    assert.equal(isCaseNotYetSaved(new ApiError({ kind: "aborted", message: "x" })), false);
  });

  it("is false for anything that is not an ApiError", () => {
    assert.equal(isCaseNotYetSaved(new Error("Case not found.")), false);
    assert.equal(isCaseNotYetSaved({ status: 404 }), false);
    assert.equal(isCaseNotYetSaved(null), false);
  });
});

describe("listReturnedFilings", () => {
  it("lists returned cases from the status filter, with their defect counts", async () => {
    const { cases, calls } = setup((call) => {
      if (call.url.includes("/corrections")) {
        return Response.json({ flags: [{}, {}], document_issues: [{}] });
      }
      return Response.json({
        count: 1,
        next: null,
        previous: null,
        results: [{ case_id: "c-1", filing_number: "F/1", party_title: "A vs B" }],
      });
    });
    const rows = await cases.listReturnedFilings();
    assert.deepEqual(rows, [
      {
        id: "c-1",
        filingNumber: "F/1",
        parties: "A vs B",
        caseType: "S-138, NI Act",
        defectCount: 3,
      },
    ]);
    // The list call carried the PENDING_CORRECTION status filter.
    assert.ok(calls[0].url.includes("status=PENDING_CORRECTION"));
  });

  it("shows the row with count 0 when the corrections read fails", async () => {
    const { cases } = setup((call) => {
      if (call.url.includes("/corrections")) return new Response("nope", { status: 500 });
      return Response.json({
        count: 1,
        next: null,
        previous: null,
        results: [{ case_id: "c-2", filing_number: "F/2", party_title: "C vs D" }],
      });
    });
    const rows = await cases.listReturnedFilings();
    assert.equal(rows[0]?.defectCount, 0);
  });
});

describe("getCorrections — an answered flag", () => {
  it("carries how it was answered and what the filer said", async () => {
    const { cases } = setup(() =>
      Response.json({
        open: true,
        flags: [
          {
            id: "f1",
            target_type: "FIELD",
            target_ref: "CHQ-1[0]",
            target_label: "Cheque date",
            section_id: "CHQ",
            reason_code: "",
            note: "",
            response: { kind: "EXPLAINED", note: "the date is correct" },
          },
        ],
        document_issues: [],
      }),
    );
    const c = await cases.getCorrections("c-1");
    assert.equal(c?.flags[0]?.answerKind, "EXPLAINED");
    assert.equal(c?.flags[0]?.answer, "the date is correct");
  });
});

describe("getCorrections — a flag the backend marked itself", () => {
  it("says so, so the screen does not ask the filer about it", async () => {
    const { cases } = setup(() =>
      Response.json({
        open: true,
        flags: [
          {
            id: "a",
            target_type: "FIELD",
            target_ref: "JUR-9",
            target_label: "Cause of action",
            section_id: "JUR",
            auto_marked_by: "f0",
          },
          {
            id: "b",
            target_type: "FIELD",
            target_ref: "CHQ-1[0]",
            target_label: "Date",
            section_id: "CHQ",
            auto_marked_by: null,
          },
        ],
        document_issues: [],
      }),
    );
    const c = await cases.getCorrections("c-1");
    assert.deepEqual(
      c?.flags.map((f) => f.autoMarked),
      [true, false],
    );
  });
});

describe("getCorrections", () => {
  it("maps flagged fields and document issues, with reason codes as labels", async () => {
    const { cases } = setup(() =>
      Response.json({
        open: true,
        mode: "MARKED",
        round: 2,
        comment: "",
        flags: [
          {
            id: "f1",
            target_type: "FIELD",
            target_ref: "CHQ-1[0]",
            target_label: "Cheque date",
            section_id: "CHQ",
            reason_code: "",
            note: "Wrong date",
          },
        ],
        document_issues: [
          {
            id: "f2",
            target_type: "DOCUMENT",
            target_ref: "doc-9",
            target_label: "Cheque scan",
            section_id: "DCM",
            reason_code: "BLURRY_UNREADABLE",
            note: "",
          },
        ],
      }),
    );
    const c = await cases.getCorrections("c-1");
    assert.ok(c);
    assert.equal(c.open, true);
    assert.equal(c.round, 2);
    assert.deepEqual(c.flags, [
      {
        id: "f1",
        ref: "CHQ-1[0]",
        kind: "field",
        label: "Cheque date",
        section: "CHQ",
        reason: null,
        note: "Wrong date",
        answer: null,
        answerKind: null,
        answerDocumentId: null,
        autoMarked: false,
      },
    ]);
    assert.deepEqual(c.documentIssues, [
      {
        id: "f2",
        ref: "doc-9",
        kind: "document",
        label: "Cheque scan",
        section: "DCM",
        reason: "Blurry / unreadable",
        note: "",
        answer: null,
        answerKind: null,
        answerDocumentId: null,
        autoMarked: false,
      },
    ]);
  });

  it("answers null (not found), not an error, on a 404", async () => {
    const { cases } = setup(() => new Response("no", { status: 404 }));
    assert.equal(await cases.getCorrections("nope"), null);
  });
});

describe("explainFlag / submitCorrections", () => {
  it("posts the explanation note to the flag's explain endpoint", async () => {
    const { cases, calls } = setup(() => Response.json({}));
    await cases.explainFlag("c-1", "flag-9", "the date is right");
    assert.equal(calls[0].method, "POST");
    assert.ok(calls[0].url.includes("/corrections/flags/flag-9/explain"));
    assert.deepEqual(calls[0].body, { note: "the date is right" });
  });

  it("submits the corrections and returns where the case went", async () => {
    const { cases, calls } = setup(() =>
      Response.json({ case_status: "PENDING_SIGN", workflow_version: 3 }),
    );
    const result = await cases.submitCorrections("c-1");
    assert.ok(calls[0].url.includes("/corrections/submit"));
    assert.deepEqual(result, { caseStatus: "PENDING_SIGN" });
  });
});

describe("replaceDocument", () => {
  it("posts the new file to the document's replace endpoint", async () => {
    const { cases, calls } = setup(() => Response.json({ case_document_id: "doc-1" }));
    await cases.replaceDocument("case-1", "doc-1", new Blob(["x"]), "new.pdf");
    assert.equal(calls[0].method, "POST");
    assert.ok(calls[0].url.includes("/cases/case-1/case-documents/doc-1/replace"));
  });

  it("returns the document that took its place, for a further replacement to name", async () => {
    const { cases } = setup(() =>
      Response.json(
        { case_document_id: "doc-2", document_type: "PROOF_OF_DISPATCH", meta: META },
        { status: 201 },
      ),
    );
    assert.deepEqual(await cases.replaceDocument("case-1", "doc-1", new Blob(["x"]), "n.pdf"), {
      caseId: "case-1",
      caseDocumentId: "doc-2",
      documentType: "PROOF_OF_DISPATCH",
    });
  });

  it("refuses a response that names no new document", async () => {
    const { cases } = setup(() => Response.json({ meta: META }, { status: 201 }));
    await assert.rejects(cases.replaceDocument("case-1", "doc-1", new Blob(["x"]), "n.pdf"));
  });
});

describe("listDocuments", () => {
  const row = (id: string, extra: Record<string, unknown> = {}) => ({
    case_document_id: id,
    document_type: "IDENTITY_PROOF",
    case_participant_id: null,
    case_evidence_id: null,
    file_name: `${id}.pdf`,
    file_size: 10,
    ...extra,
  });

  it("reads each document with what it is linked to", async () => {
    const { cases, calls } = setup(() =>
      Response.json({
        count: 2,
        next: null,
        previous: null,
        results: [row("d1", { case_participant_id: "p1" }), row("d2", { case_evidence_id: "e1" })],
        meta: META,
      }),
    );
    assert.deepEqual(await cases.listDocuments("case-1"), [
      {
        caseDocumentId: "d1",
        documentType: "IDENTITY_PROOF",
        caseParticipantId: "p1",
        caseEvidenceId: null,
        fileName: "d1.pdf",
        fileSize: 10,
        isDigital: null,
        displayName: null,
      },
      {
        caseDocumentId: "d2",
        documentType: "IDENTITY_PROOF",
        caseParticipantId: null,
        caseEvidenceId: "e1",
        fileName: "d2.pdf",
        fileSize: 10,
        isDigital: null,
        displayName: null,
      },
    ]);
    assert.ok(calls[0].url.startsWith("/api/v1/cases/case-1/case-documents"));
  });

  it("follows the pages — the backend lists twenty at a time", async () => {
    const { cases, calls } = setup((call) =>
      call.url.includes("page=2")
        ? Response.json({ count: 2, next: null, results: [row("d2")], meta: META })
        : Response.json({
            count: 2,
            next: "http://backend/case-documents/?page=2",
            results: [row("d1")],
            meta: META,
          }),
    );
    const documents = await cases.listDocuments("case-1");
    assert.deepEqual(
      documents.map((d) => d.caseDocumentId),
      ["d1", "d2"],
    );
    assert.equal(calls.length, 2);
  });

  it("refuses a body that is not a page", async () => {
    const { cases } = setup(() => Response.json({ meta: META }));
    await assert.rejects(cases.listDocuments("case-1"));
  });
});
