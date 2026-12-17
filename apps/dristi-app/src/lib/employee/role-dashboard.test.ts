import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { courtDocket, courtMeasures } from "./court-docket";
import { OLD_CASE_DAYS } from "./court-flow";
import {
  closedByMethod,
  courtHealth,
  courtSummary,
  dashList,
  dashboardSeat,
  filedAgainstClosed,
  SEAT_LAYOUT,
  stageCounts,
  RAIL_GROUPS,
  railGroups,
  type DashboardSeat,
} from "./role-dashboard";

const docket = courtDocket("2026-12-15");

describe("which page a seat lands on", () => {
  it("gives the three court seats a page, and the CMO/FSO's to the scrutiny officer and Ahlmad", () => {
    assert.equal(dashboardSeat("magistrate"), "magistrate");
    assert.equal(dashboardSeat("bench-clerk"), "bench-clerk");
    assert.equal(dashboardSeat("scrutiny-officer"), "cmo");
    assert.equal(dashboardSeat("ahlmad"), "cmo");
    assert.equal(dashboardSeat("typist"), null);
    assert.equal(dashboardSeat("post-officer"), null);
  });

  it("lands daily staff on their lists and the magistrate on the numbers", () => {
    assert.equal(SEAT_LAYOUT.cmo.lands, "lists");
    assert.equal(SEAT_LAYOUT["bench-clerk"].lands, "lists");
    assert.equal(SEAT_LAYOUT.magistrate.lands, "numbers");
  });
});

describe("court health", () => {
  const health = courtHealth(docket, 8);

  it("gives every number a year of monthly points ending on its own value", () => {
    for (const stat of Object.values(health)) {
      assert.equal(stat.series.length, 12, stat.id);
      assert.equal(stat.seriesLabels.length, 12, stat.id);
      assert.equal(stat.series[stat.series.length - 1], stat.value, stat.id);
    }
  });

  it("counts today's pending on the ST and CMP registers, as the dashboard does", () => {
    const m = courtMeasures(docket);
    assert.equal(health.pending.value, m.stPending.length + m.cmpPending.length);
  });

  it("reads the change against the point before, and says the target", () => {
    const s = health.pending.series;
    assert.equal(health.pending.change, s[s.length - 1] - s[s.length - 2]);
    assert.equal(health.judgments.change, null);
    assert.equal(health.judgments.caption, "this month · target 8");
    assert.equal(courtHealth(docket, null).judgments.caption, "this month");
  });
});

describe("the seats' lists", () => {
  const seats = Object.keys(SEAT_LAYOUT) as DashboardSeat[];

  it("resolves every list on every seat, worst case first", () => {
    for (const seat of seats) {
      for (const group of SEAT_LAYOUT[seat].groups) {
        for (const id of group.lists) {
          const list = dashList(id, docket);
          assert.equal(list.id, id);
          if (list.rows === null) {
            assert.ok(list.missing, `${id} says why it has no rows`);
            continue;
          }
          /* The hearing list runs soonest first; the rest longest first. */
          const asc = list.soonestFirst === true;
          for (let i = 1; i < list.rows.length; i++) {
            const [a, b] = [list.rows[i - 1].days, list.rows[i].days];
            assert.ok(asc ? a <= b : a >= b, `${id} is in order`);
          }
        }
      }
    }
  });

  it("gives each row a key of its own within a list", () => {
    for (const seat of seats) {
      for (const id of SEAT_LAYOUT[seat].groups.flatMap((g) => g.lists)) {
        const rows = dashList(id, docket).rows ?? [];
        assert.equal(new Set(rows.map((r) => r.key)).size, rows.length, id);
      }
    }
  });

  it("marks what DRISTI does not record as missing, not as empty", () => {
    for (const id of ["byOffice", "mismatch"] as const) {
      assert.equal(dashList(id, docket).rows, null);
    }
  });

  it("reads the two cover lists from demo covers, never the same process on both", () => {
    const out = dashList("coverNotSubmitted", docket).rows ?? [];
    const back = dashList("coverNotBack", docket).rows ?? [];
    assert.ok(out.length > 0 && back.length > 0);
    const keys = new Set(out.map((r) => r.key));
    for (const r of back) assert.ok(!keys.has(r.key), r.key);
    /* A summons read as sent went with its cover. */
    const sent = new Set((dashList("summons", docket).rows ?? []).map((r) => r.key));
    for (const r of out) assert.ok(!sent.has(r.key), r.key);
  });

  it("keeps old cases to those filed over six months ago, as the dashboard counts them", () => {
    for (const r of dashList("oldest", docket).rows ?? []) assert.ok(r.days > OLD_CASE_DAYS);
  });
});

describe("explore", () => {
  it("counts pending cases by stage to the same total as the dashboard", () => {
    const total = stageCounts(docket).reduce((sum, p) => sum + p.value, 0);
    assert.equal(total, courtMeasures(docket).pending.length);
  });

  it("reads a year of closed against filed, and closures by method", () => {
    assert.equal(filedAgainstClosed(docket).length, 12);
    assert.ok(closedByMethod(docket).some((p) => p.value > 0));
  });
});

describe("the For you rail (round 4, option B)", () => {
  it("shows a row only for a recorded list with cases in it, and no empty group", () => {
    for (const seat of Object.keys(RAIL_GROUPS) as DashboardSeat[]) {
      for (const group of railGroups(seat, docket)) {
        assert.ok(group.items.length > 0, `${seat}: ${group.title} is empty`);
        for (const tile of group.items) {
          assert.ok(tile.rows.length > 0, `${seat}: ${tile.list.id} is empty`);
          assert.ok(RAIL_GROUPS[seat].some((g) => g.title === group.title && g.lists.includes(tile.list.id)));
        }
      }
    }
  });

  it("counts an urgent part no larger than its list, and says the worst case when nothing is urgent", () => {
    for (const tile of railGroups("bench-clerk", docket).flatMap((g) => g.items)) {
      if (tile.urgent) assert.ok(tile.urgent.count > 0 && tile.urgent.count <= tile.rows.length);
      else assert.ok(tile.worst.length > 0);
    }
  });

  it("reads the court the same for every seat, and its parts add up", () => {
    const s = courtSummary(docket);
    assert.equal(s.pending.st + s.pending.cmp, s.pending.value);
    assert.equal(s.ages.young.length + s.ages.middle.length + s.ages.old.length, s.pending.value);
    assert.equal(s.year.contested + s.year.uncontested, s.year.disposed);
    assert.equal(
      s.pastLimit,
      s.stages.reduce((sum, st) => sum + st.past, 0),
    );
    assert.ok(s.ages.old.every((r) => r.days > OLD_CASE_DAYS));
  });
});
