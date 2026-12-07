import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dscAgentUrl, DscAgentError, readDscAgentAnswer, signWithDscAgent } from "./dsc-agent";
import type { SigningRequest } from "./types";

function request(url = "http://localhost:1620/sign"): SigningRequest {
  return {
    transactionId: "txn-1",
    expiresAt: "",
    url,
    method: "POST",
    fields: { digest: "9f86", hash_algorithm: "sha256", transaction_id: "txn-1" },
    completion: "CLIENT_SIGNATURE",
  };
}

/** A `fetch` that answers `body` as JSON, recording what it was asked. */
function answering(body: unknown) {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    asked.push({ url: String(input), init });
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  };
  return { fetchImpl, asked };
}

function failureOf(error: unknown) {
  assert.ok(error instanceof DscAgentError);
  return error.failure;
}

describe("dscAgentUrl", () => {
  it("accepts an address on this computer, with or without a port", () => {
    assert.equal(dscAgentUrl("http://localhost:1620/sign"), "http://localhost:1620/sign");
    assert.ok(dscAgentUrl("http://127.0.0.1:1620/sign"));
    assert.ok(dscAgentUrl("https://localhost/sign"));
    assert.ok(dscAgentUrl("http://[::1]:1620/sign"));
  });

  it("refuses anywhere else", () => {
    assert.equal(dscAgentUrl("https://agent.example/sign"), null);
    assert.equal(dscAgentUrl("http://localhost.example/sign"), null);
    assert.equal(dscAgentUrl("/esign/sandbox"), null);
    assert.equal(dscAgentUrl("javascript:alert(1)"), null);
  });
});

describe("readDscAgentAnswer", () => {
  it("reads the signature", () => {
    assert.equal(readDscAgentAnswer({ status: "ok", pkcs7: "MIIB", error: "" }), "MIIB");
  });

  it("reports the utility's own reason", () => {
    assert.throws(
      () => readDscAgentAnswer({ status: "failed", pkcs7: "", error: "wrong PIN" }),
      (error) => {
        assert.deepEqual(failureOf(error), { kind: "failed", message: "wrong PIN" });
        return true;
      },
    );
  });

  it("treats an ok with no signature, or no answer, as a failure without a reason", () => {
    for (const body of [{ status: "ok", pkcs7: "" }, null, "text"]) {
      assert.throws(
        () => readDscAgentAnswer(body),
        (error) => {
          assert.deepEqual(failureOf(error), { kind: "failed", message: "" });
          return true;
        },
      );
    }
  });
});

describe("signWithDscAgent", () => {
  it("posts the backend's fields as JSON and answers the signature", async () => {
    const { fetchImpl, asked } = answering({ status: "ok", pkcs7: "MIIB" });
    assert.equal(await signWithDscAgent(request(), { fetchImpl }), "MIIB");
    assert.equal(asked.length, 1);
    assert.equal(asked[0].url, "http://localhost:1620/sign");
    assert.equal(asked[0].init?.method, "POST");
    assert.deepEqual(asked[0].init?.headers, {
      "Content-Type": "application/json",
      Accept: "application/json",
    });
    assert.deepEqual(JSON.parse(String(asked[0].init?.body)), request().fields);
  });

  it("never calls an address off this computer", async () => {
    const { fetchImpl, asked } = answering({ status: "ok", pkcs7: "MIIB" });
    await assert.rejects(
      signWithDscAgent(request("https://agent.example/sign"), { fetchImpl }),
      (error) => {
        assert.deepEqual(failureOf(error), { kind: "bad-address" });
        return true;
      },
    );
    assert.equal(asked.length, 0);
  });

  it("reads a refused connection as the utility not running", async () => {
    const fetchImpl: typeof fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(signWithDscAgent(request(), { fetchImpl }), (error) => {
      assert.deepEqual(failureOf(error), { kind: "unreachable" });
      return true;
    });
  });

  it("reads an answer that is not JSON as a failure", async () => {
    const fetchImpl: typeof fetch = async () => new Response("<html>", { status: 500 });
    await assert.rejects(signWithDscAgent(request(), { fetchImpl }), (error) => {
      assert.equal(failureOf(error).kind, "failed");
      return true;
    });
  });
});
