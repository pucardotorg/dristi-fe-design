import type { Metadata } from "next";

import { CourtDashboardForSeat } from "@/components/employee/court-dashboard-for-seat";
import { COURT_DASHBOARD } from "@/lib/employee/navigation";

export const metadata: Metadata = { title: COURT_DASHBOARD.label };

/**
 * `/employee` — the dashboard, round 4 option E (owner, 2026-12-16): the seat's lists as a
 * strip of tiles (For you), then the court's shared numbers (The court). The rail's
 * Dashboard row opens it; the previous dashboard stays at `/employee/dashboard-v3`.
 * The magistrate sees their own dashboard here instead (`CourtDashboardForSeat`).
 *
 * The title comes from `COURT_DASHBOARD` rather than being spelled again, so the rail's
 * row and this page cannot end up calling one destination two things.
 */
export default function CourtDashboardPage() {
  return <CourtDashboardForSeat />;
}
