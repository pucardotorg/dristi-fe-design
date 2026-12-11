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
    assert.deepEqual(await cases.getFilingSettings(), { nativelyDigital: true });
    assert.equal(
      calls[0].url,
      "/api/v1/public-configuration/ui_efiling/natively_digital_document_submission_on",
    );
  });

  it("reads a switch with no row as off", async () => {
    const { cases } = setup(() =>
      Response.json(
        { errors: [{ code: "E00404", message: "Not found." }], meta: META },
        { status: 404 },
      ),
    );
    assert.deepEqual(await cases.getFilingSettings(), { nativelyDigital: false });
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
