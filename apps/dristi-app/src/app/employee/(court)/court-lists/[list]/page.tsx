import type { Metadata } from "next";

import { CourtListScreen } from "@/components/employee/court-list-screen";

export const metadata: Metadata = { title: "Cases" };

/**
 * `/employee/court-lists/<list>` — one of the court tab's case lists in full: the side
 * panel's "Open as a page" (owner, 2026-12-17). The list is worked out from the court's
 * docket in the browser, so a slug that names no list is not found there.
 */
export default async function CourtListPage({ params }: { params: Promise<{ list: string }> }) {
  return <CourtListScreen slug={(await params).list} />;
}
