import { test } from "node:test";
import assert from "node:assert/strict";

import {
  outcomeOfFinish,
  outcomeOnArrival,
  parseEsignOutcome,
  reopensAt,
  retriesSameAttempt,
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

test("retries only an attempt C-DAC closed; Back and a lapsed attempt start a new one", () => {
  assert.equal(retriesSameAttempt("failed"), true);
  // Left by the browser's Back: C-DAC sends no callback, so it stays PENDING and _retry refuses it.
  assert.equal(retriesSameAttempt("unfinished"), false);
  assert.equal(retriesSameAttempt("expired"), false);
});

test("after Back, Aadhaar e-sign reopens only when the open attempt expires", () => {
  const now = new Date("2026-12-11T10:05:00.000Z");
  const attempt = {
    transactionId: "t1",
    startedAt: "2026-12-11T10:00:00.000Z",
    expiresAt: "2026-12-11T10:15:00.000Z",
  };
  assert.deepEqual(reopensAt("unfinished", attempt, now), new Date(attempt.expiresAt));
  // Past its expiry, or another outcome: the backend no longer holds an open attempt.
  assert.equal(reopensAt("unfinished", attempt, new Date("2026-12-11T10:15:00.000Z")), null);
  assert.equal(reopensAt("failed", attempt, now), null);
  assert.equal(reopensAt("expired", attempt, now), null);
  // Saved before the draft kept the expiry, or unreadable: no wait; the backend decides.
  assert.equal(
    reopensAt("unfinished", { transactionId: "t1", startedAt: attempt.startedAt }, now),
    null,
  );
  assert.equal(reopensAt("unfinished", { ...attempt, expiresAt: "soon" }, now), null);
  assert.equal(reopensAt("unfinished", null, now), null);
});
