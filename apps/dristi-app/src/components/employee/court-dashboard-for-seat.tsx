"use client";

import { CommandStripDashboard } from "@/components/employee/command-strip-dashboard";
import { MagistrateDashboardScreen } from "@/components/employee/magistrate-dashboard-screen";
import { useCourtRole } from "@/components/employee/use-court-role";

/**
 * `/employee` by seat (owner, 2026-12-16): the magistrate sees their version 1 dashboard,
 * how the court is doing and then what needs them; every other seat keeps the round 4
 * dashboard. One address for both, so the rail, search and every "Dashboard ›" trail
 * lead to the right one without knowing the seat.
 */
export function CourtDashboardForSeat() {
  const seat = useCourtRole();
  return seat === "magistrate" ? <MagistrateDashboardScreen /> : <CommandStripDashboard />;
}
