import { requireFlag } from "@/lib/flags/server";

/**
 * The Section 25 (PSS Act) placeholder sits behind `FF_PSS_FILING`, like its row on the
 * Start filing card; with it off, the address answers "not found".
 */
export default function PssFilingLayout({ children }: { children: React.ReactNode }) {
  requireFlag("FF_PSS_FILING");
  return children;
}
