import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { courtDocket, courtMeasures, daysInStage, STAGES } from "./court-docket";
import {
  CARD_IDS,
  endings,
  judgmentYear,
  needsCards,
  quantile,
  stageSpread,
  yearBand,
  yearBands,
} from "./magistrate-dashboard";
import { dashList, judgmentPace, type HealthStat } from "./role-dashboard";

const docket = courtDocket("2026-12-15");

const stat = (series: number[], better: "up" | "down"): HealthStat => ({
  id: "pending",
  label: "Test",
  value: series[series.length - 1],
  unit: "cases",
  series,
  seriesLabels: series.map(String),
  change: null,
  better,
  caption: "today",
});

describe("a number against its own year", () => {
  it("takes the usual range as the middle 8 of 12 months", () => {
    const band = yearBand(stat([565, 581, 600, 627, 633, 686, 726, 740, 760, 764, 773, 866], "down"));
    assert.equal(band.low, 600);
    assert.equal(band.high, 764);
    assert.equal(band.min, 565);
    assert.equal(band.max, 866);
  });

  it("calls a record high bad news when fewer is better, good news when more is", () => {
    const rising = [47, 31, 41, 59, 59, 52, 49, 54, 53, 65, 49, 67];
    assert.deepEqual([yearBand(stat(rising, "down")).verdict, yearBand(stat(rising, "down")).tone], ["highest", "bad"]);
    assert.equal(yearBand(stat(rising, "up")).tone, "good");
  });

  it("reads a year that barely moves as steady, with no tone", () => {
    const band = yearBand(stat([17, 18, 17, 17, 17, 18, 17, 17, 18, 18, 17, 18], "down"));
    assert.equal(band.verdict, "steady");
    assert.equal(band.tone, "none");
  });

  it("says higher than usual for a value above the range that is not the year's highest", () => {
    const band = yearBand(stat([72, 89, 84, 84, 81, 92, 64, 70, 83, 83, 97, 93], "up"));
    assert.equal(band.verdict, "higher");
    assert.equal(band.tone, "good");
  });

  it("draws the six cards from the court's own numbers", () => {
    const bands = yearBands(docket);
    assert.deepEqual(
      bands.map((b) => b.stat.id),
      CARD_IDS,
    );
    for (const b of bands) assert.ok(b.low <= b.high && b.min <= b.low && b.high <= b.max);
  });
});

describe("stages against their limits", () => {
  const spread = stageSpread(docket);
  const m = courtMeasures(docket);

  it("counts every stage's cases and those past its limit as the court does", () => {
    assert.equal(spread.length, STAGES.length);
    for (const s of spread) {
      assert.equal(s.cases, m.byStage[s.key].length);
      assert.equal(s.past, m.overdue[s.key].length);
      assert.ok(s.median <= s.slowest);
    }
  });

  it("names the case that has waited longest in each stage", () => {
    for (const s of spread) {
      const days = m.byStage[s.key].map((c) => daysInStage(c, docket.today));
      if (!days.length) {
        assert.equal(s.longest, null);
        continue;
      }
      assert.equal(s.longest?.days, Math.max(...days));
      const named = m.byStage[s.key].find((c) => c.caseNumber === s.longest?.caseNumber);
      assert.equal(named && daysInStage(named, docket.today), s.longest?.days);
    }
  });

  it("reads the median and the slowest tenth off sorted days", () => {
    const days = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    assert.equal(quantile(days, 0.5), 6);
    assert.equal(quantile(days, 0.9), 10);
    assert.equal(quantile([], 0.5), 0);
  });
});

describe("how cases end", () => {
  const e = endings(docket);
  const lineOf = (key: string) => e.lines.find((l) => l.key === key)!;
  const items = e.lines.filter((l) => l.kind === "item");

  it("adds contested and uncontested up to all disposed, and each group up from its ways of ending", () => {
    assert.ok(e.disposed > 0);
    assert.equal(lineOf("disposed").cases.length, e.disposed);
    assert.equal(lineOf("contested").cases.length + lineOf("uncontested").cases.length, e.disposed);
    assert.equal(lineOf("contested").cases.length, lineOf("convicted").cases.length + lineOf("acquitted").cases.length);
    assert.equal(
      items.reduce((sum, l) => sum + l.cases.length, 0),
      e.disposed,
    );
  });

  it("keeps the move to long pending apart, with no share of disposals", () => {
    const aside = e.lines.at(-1)!;
    assert.equal(aside.key, "longPending");
    assert.equal(aside.share, null);
    assert.equal(lineOf("disposed").share, 100);
  });

  it("lists each line's cases longest first, and reads its median off them", () => {
    for (const l of e.lines) {
      for (let i = 1; i < l.cases.length; i++) assert.ok(l.cases[i - 1].days >= l.cases[i].days);
      if (l.cases.length) assert.ok(l.medianDays >= l.cases.at(-1)!.days && l.medianDays <= l.cases[0].days);
    }
  });

  it("gives four quarters of three months each, shares of that quarter's disposals", () => {
    assert.equal(e.quarters.length, 4);
    for (const q of e.quarters) {
      const sum = Object.entries(q.shares).filter(([k]) => k !== "longPending").reduce((a, [, b]) => a + b, 0);
      if (q.disposed) assert.ok(Math.abs(sum - 100) <= 3, `${q.label} shares add to ${sum}`);
    }
  });
});

describe("judgments", () => {
  it("shows twelve complete months, then this month so far", () => {
    const j = judgmentYear(docket);
    assert.equal(j.months.length, 13);
    assert.equal(j.months.filter((m) => m.partial).length, 1);
    assert.ok(j.months[12].partial);
    assert.equal(j.months[12].value, judgmentPace(docket).now);
  });
});

describe("needs you", () => {
  const cards = needsCards(docket);

  it("leaves out an empty list", () => {
    for (const c of cards) assert.ok(c.rows.length > 0);
  });

  it("merges the CMO's unpaid process and summons with no update, longest first", () => {
    const chase = cards.find((c) => c.id === "chase");
    const expected = (dashList("unpaid", docket).rows?.length ?? 0) + (dashList("summons", docket).rows?.length ?? 0);
    if (expected) {
      assert.ok(chase);
      assert.equal(chase.rows.length, expected);
      assert.equal(new Set(chase.rows.map((r) => r.key)).size, expected);
      for (let i = 1; i < chase.rows.length; i++) assert.ok(chase.rows[i - 1].days >= chase.rows[i].days);
    }
  });

  it("gives every case somewhere to open: unpaid to its payment, no update to its process status", () => {
    for (const c of cards) for (const r of c.rows) assert.ok(r.opens.length > 0, `${c.id} ${r.key}`);
    const chase = cards.find((c) => c.id === "chase");
    for (const r of chase?.rows ?? [])
      assert.equal(r.opens, r.key.startsWith("unpaid-") ? "the payment task for this process" : "the case's process status");
  });

  it("previews each card by next hearing, soonest first", () => {
    for (const c of cards) {
      assert.ok(c.preview.length <= 3 && c.preview.length <= c.rows.length);
      const at = (r: (typeof c.preview)[number]) => r.case.nextHearing ?? Number.POSITIVE_INFINITY;
      for (let i = 1; i < c.preview.length; i++) assert.ok(at(c.preview[i - 1]) <= at(c.preview[i]));
      const soonest = Math.min(...c.rows.map(at));
      if (c.preview.length) assert.equal(at(c.preview[0]), soonest);
    }
  });

  it("opens every card's list on a page of its own, the CMO's process included", () => {
    for (const c of cards) assert.match(c.href, /^\/employee\/for-you\/[a-z-]+$/);
    const chase = cards.find((c) => c.id === "chase");
    if (chase) assert.equal(chase.href, "/employee/for-you/process-to-chase");
  });

  it("keeps reserved for judgment first when it has cases", () => {
    if ((dashList("ready", docket).rows ?? []).length) assert.equal(cards[0].id, "ready");
  });
});
