import { redirect } from "next/navigation";

/**
 * Additional details templates are managed in Settings › Templates now (stakeholder,
 * 30 Nov 2026), so the old formats page sends its bookmarks there.
 */
export default function DetailsFormatsPage() {
  redirect("/settings?section=templates");
}
