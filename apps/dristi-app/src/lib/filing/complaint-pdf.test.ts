import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ApiError } from "@/lib/api";

import { complaintPdfRefused } from "./complaint-pdf";

const http = (status: number) => new ApiError({ kind: "http", status, message: "x" });

describe("complaintPdfRefused", () => {
  it("is a refusal when the server turns this draft down", () => {
    assert.equal(complaintPdfRefused(http(400)), true);
    assert.equal(complaintPdfRefused(http(422)), true);
  });

  it("leaves failures worth another try as failures", () => {
    assert.equal(complaintPdfRefused(http(500)), false);
    assert.equal(complaintPdfRefused(http(401)), false);
    assert.equal(complaintPdfRefused(http(429)), false);
    assert.equal(complaintPdfRefused(new ApiError({ kind: "network", message: "x" })), false);
    assert.equal(complaintPdfRefused(new Error("x")), false);
  });
});
