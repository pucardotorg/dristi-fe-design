import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { courtDocket } from "./court-docket";
import { trendPresets } from "./court-flow";
import { courtTrends, pendingParts, TREND_IDS } from "./court-trends";
import { yearBand } from "./magistrate-dashboard";
import { registerMonths } from "./magistrate-view";
import { courtHealth } from "./role-dashboard";

const docket = courtDocket("2026-12-16");
const trends = courtTrends(docket);
const byId = Object.fromEntries(trends.map((t) => [t.id, t]));
const health = courtHealth(docket, null);

describe("court trends, last 12 months", () => {
  it("lists the seven measures in order, Jan to today", () => {
    assert.deepEqual(
      trends.map((t) => t.id),
      TREND_IDS,
    );
    for (const t of trends) {
      assert.equal(t.months.length, 12);
      assert.equal(t.months[0].label, "Jan ’26");
    }
  });

  it("reads stocks exactly as the dashboard's cards do", () => {
    for (const id of ["pending", "old", "onProcess"] as const) assert.deepEqual(byId[id].months.map((m) => m.value), health[id].series, id);
  });

  it("splits pending into ST and CMP that add up to each month's count, as the register check counts them", () => {
    for (const m of byId.pending.months) {
      const [st, cmp] = (m.parts ?? "").replace(/,/g, "").match(/\d+/g)!.map(Number);
      assert.equal(st + cmp, m.value, m.full);
    }
    const now = registerMonths(docket, 0)[0];
    assert.deepEqual(pendingParts(docket, docket.today), { st: now.stPending, cmp: now.cmpPending });
  });

  it("reads flows' complete months exactly as the cards do", () => {
    for (const id of ["disposalRate", "timeToDisposal", "hearingGap"] as const) {
      assert.deepEqual(byId[id].months.slice(0, 11).map((m) => m.value), health[id].series.slice(1), id);
    }
    assert.deepEqual(byId.judgments.months.map((m) => m.value), health.judgments.series);
  });

  it("judges a measure exactly as its card does", () => {
    for (const id of ["pending", "old", "onProcess", "disposalRate", "timeToDisposal", "hearingGap"] as const) {
      const card = yearBand(health[id]);
      const band = byId[id].band!;
      assert.equal(band.verdict, card.verdict, id);
      assert.equal(band.tone, card.tone, id);
      assert.deepEqual([band.low, band.high], [card.low, card.high], id);
    }
  });

  it("ends a stock on today and judges it", () => {
    const pending = byId.pending;
    assert.equal(pending.months[11].today, true);
    assert.equal(pending.months[11].label, "16 Dec");
    assert.equal(pending.latest, 11);
  });

  it("draws a flow's month still running but judges the month before", () => {
    for (const id of ["disposalRate", "timeToDisposal", "hearingGap", "judgments"] as const) {
      const t = byId[id];
      assert.equal(t.months[11].partial, true, id);
      assert.equal(t.months[11].label, "1–16 Dec", id);
      assert.equal(t.latest, 10, id);
    }
    assert.match(byId.disposalRate.months[10].parts ?? "", /^\d+ closed of \d+ filed$/);
  });
});

describe("court trends, a picked range", () => {
  it("covers whole months, the last read to the range's last day", () => {
    const t = courtTrends(docket, { from: Date.UTC(2026, 2, 10), to: Date.UTC(2026, 7, 17) });
    const pending = t.find((x) => x.id === "pending")!;
    assert.deepEqual(
      pending.months.map((m) => m.label),
      ["Mar ’26", "Apr", "May", "Jun", "Jul", "17 Aug"],
    );
    assert.equal(pending.months[5].onDay, true);
    assert.equal(pending.months[5].today, false);
    const judgments = t.find((x) => x.id === "judgments")!;
    assert.equal(judgments.months[5].label, "1–17 Aug");
    assert.equal(judgments.latest, 4);
  });

  it("judges a short range against the year before its latest month", () => {
    const t = courtTrends(docket, { from: Date.UTC(2026, 8, 1), to: Date.UTC(2026, 9, 31) });
    const judgments = t.find((x) => x.id === "judgments")!;
    assert.deepEqual(
      judgments.months.map((m) => m.label),
      ["Sep ’26", "Oct"],
    );
    assert.ok(judgments.band, "a two-month range still gets a verdict");
    assert.equal(judgments.band!.stat.series.length, 12);
    assert.equal(judgments.band!.stat.value, judgments.months[1].value);
    /* October against Nov 2025 – Oct 2026: the same months the 12-month view holds up to October. */
    assert.equal(judgments.band!.stat.series[10], judgments.months[0].value);
  });

  it("reaches back to every quick pick without error", () => {
    for (const p of trendPresets(docket)) {
      const t = courtTrends(docket, p.period);
      for (const x of t) assert.ok(x.months.length >= 1, p.label);
    }
  });
});
