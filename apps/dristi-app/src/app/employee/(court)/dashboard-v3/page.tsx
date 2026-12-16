import type { Metadata } from "next";

import { CourtDashboardScreen } from "@/components/employee/court-dashboard-screen";

export const metadata: Metadata = { title: "Dashboard (previous)" };

/**
 * `/employee/dashboard-v3` — the previous dashboard (Court · For you tabs), kept beside the
 * role dashboards for comparison once `/employee` moved to them (owner, 2026-12-15). Not
 * on the rail.
 */
export default function PreviousDashboardPage() {
  return <CourtDashboardScreen />;
}
