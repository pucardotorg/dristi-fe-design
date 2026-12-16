import { redirect } from "next/navigation";

import { COURT_DASHBOARD } from "@/lib/employee/navigation";

/** `/employee/dashboard-v4` — where the role dashboards were built; they are `/employee` now. */
export default function RoleDashboardPage() {
  redirect(COURT_DASHBOARD.href);
}
