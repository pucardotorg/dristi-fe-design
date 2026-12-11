import { test } from "node:test";
import assert from "node:assert/strict";

import {
  outcomeOfFinish,
  outcomeOnArrival,
  paperReasonAfter,
  parseEsignOutcome,
} from "./esign-outcome";

test("reads only the outcomes Sign knows from ?esign=", () => {
  assert.equal(parseEsignOutcome("signed"), "signed");
  assert.equal(parseEsignOutcome("failed"), "failed");
  assert.equal(parseEsignOutcome("not-recorded"), "not-recorded");
  assert.equal(parseEsignOutcome("whatever"), null);
  assert.equal(parseEsignOutcome(null), null);
});

test("turns the landing route's result into Sign's outcome", () => {
  assert.equal(outcomeOfFinish({ kind: "signed", draftId: "d" }), "signed");
  assert.equal(outcomeOfFinish({ kind: "pending", draftId: "d" }), "pending");
  assert.equal(outcomeOfFinish({ kind: "failed", draftId: "d", reason: "declined" }), "failed");
  assert.equal(outcomeOfFinish({ kind: "failed", draftId: "d", reason: "expired" }), "expired");
  assert.equal(
    outcomeOfFinish({ kind: "failed", draftId: "d", reason: "not-recorded" }),
    "not-recorded",
  );
});

test("an attempt still open on arrival is one the person left unfinished", () => {
  assert.equal(outcomeOnArrival("SIGNING"), "unfinished");
  assert.equal(outcomeOnArrival("PENDING"), "unfinished");
  assert.equal(outcomeOnArrival("FAILURE"), "failed");
  assert.equal(outcomeOnArrival("EXPIRED"), "expired");
  assert.equal(outcomeOnArrival("SUCCESS"), "finish");
});

test("starts paper on the reason the outcome points to, and on none when it says nothing", () => {
  assert.equal(paperReasonAfter("expired"), "otp-not-received");
  assert.equal(paperReasonAfter("pending"), "server-not-responding");
  assert.equal(paperReasonAfter("not-recorded"), "server-not-responding");
  assert.equal(paperReasonAfter("failed"), null);
  assert.equal(paperReasonAfter("unfinished"), null);
});
