import { requireFlag } from "@/lib/flags/server";

/**
 * Every bulk filing screen sits behind `FF_BULK_EFILING`. With it off, a typed or saved
 * address answers "not found", the same as a page that does not exist; the dashboard card
 * that leads here is hidden too (`filings-dashboard.tsx`).
 */
export default function BulkFilingLayout({ children }: { children: React.ReactNode }) {
  requireFlag("FF_BULK_EFILING");
  return children;
}
