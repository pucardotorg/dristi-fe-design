import type { Metadata } from "next";

import { MagistrateDashboardScreen } from "@/components/employee/magistrate-dashboard-screen";
import { COURT_DASHBOARD } from "@/lib/employee/navigation";

export const metadata: Metadata = { title: COURT_DASHBOARD.label };

/**
 * `/employee/dashboard-v5` — the magistrate's dashboard, version 1, built from the problem
 * statement doc (owner, 2026-12-16). Beside `/employee` while it is reviewed; `/employee`
 * keeps round 4 option E until the owner moves the rail's Dashboard row here.
 */
export default function MagistrateDashboardPage() {
  return <MagistrateDashboardScreen />;
}
