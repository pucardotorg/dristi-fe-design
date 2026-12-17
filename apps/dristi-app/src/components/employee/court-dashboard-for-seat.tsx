"use client";

import { CommandStripDashboard } from "@/components/employee/command-strip-dashboard";
import { MagistrateDashboardScreen } from "@/components/employee/magistrate-dashboard-screen";
import { useCourtRole } from "@/components/employee/use-court-role";
import { dashboardSeat } from "@/lib/employee/role-dashboard";

/**
 * `/employee` by seat (owner, 2026-12-16): the magistrate sees their version 1 dashboard,
 * how the court is doing and then what needs them; every other seat keeps the round 4
 * dashboard. One address for both, so the rail, search and every "Dashboard ›" trail
 * lead to the right one without knowing the seat.
 *
 * The scrutiny officer (the CMO / FSO, owner 2026-12-17), or the Ahlmad where that seat is
 * missing, gets the same page with only the CMO's lists on Needs you; the bench clerk (owner,
 * same day) with theirs. The other seats keep the round 4 dashboard until theirs is designed.
 */
export function CourtDashboardForSeat() {
  const seat = useCourtRole();
  const dashboard = dashboardSeat(seat);
  return dashboard === null ? <CommandStripDashboard /> : <MagistrateDashboardScreen />;
}
