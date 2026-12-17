/**
 * The seats' own lists on the dashboard's "For you" tab: each is a card there, and a page
 * of its own one click away at `/employee/for-you/<slug>`. Names and routes only, so the
 * rail's trail can name the page without reaching into components.
 *
 * The magistrate's (note 1.2, Magistrate b–d, plus the cases reserved for judgment) and
 * the CMO / FSO's (CMO/FSO a–c; the scrutiny officer's seat, owner, 2026-11-17). Silent
 * cases and no next hearing date are on both. The two cover lists (3b(b), 3d) are the
 * scrutiny officer's alone, on demo data (owner, 2026-12-17). The bench clerk's process
 * and running-late lists (§4 C–D) have pages too (owner, 2026-12-17).
 */

export type ForYouListId =
  | "reserved"
  | "undated"
  | "far"
  | "silent"
  | "unpaid"
  | "summons"
  | "chase"
  | "coverNotSubmitted"
  | "coverNotBack"
  | "hearingSoon"
  | "undelivered"
  | "overdue";

export const FOR_YOU_LISTS: { id: ForYouListId; slug: string; title: string }[] = [
  { id: "reserved", slug: "reserved-for-judgment", title: "Reserved for judgment" },
  { id: "undated", slug: "no-next-hearing", title: "No next hearing date" },
  { id: "far", slug: "next-date-far-off", title: "Next date far off" },
  { id: "silent", slug: "silent-cases", title: "Silent cases" },
  { id: "unpaid", slug: "payment-not-made", title: "Payment not made" },
  { id: "summons", slug: "summons-with-no-update", title: "Summons with no update" },
  /* The two process lists in one, as the magistrate's dashboard card counts them (owner,
     2026-12-16): its "View all" opens a page like the other cards'. */
  { id: "chase", slug: "process-to-chase", title: "Process to chase" },
  { id: "coverNotSubmitted", slug: "paid-cover-not-submitted", title: "Paid, cover not submitted" },
  /* The days are `COVER_BACK_DAYS` in `cmo-view.ts`: this file holds names only. */
  { id: "coverNotBack", slug: "cover-not-back", title: "Cover not back, hearing in 7 days" },
  /* The day counts are `COURT_LIMITS.process` in `court-docket.ts`. */
  { id: "hearingSoon", slug: "process-pending-hearing-soon", title: "Process pending, hearing in 14 days" },
  { id: "undelivered", slug: "not-delivered", title: "Not delivered over 14 days" },
  { id: "overdue", slug: "past-stage-limit", title: "Past a stage's limit" },
];

export const forYouListHref = (id: ForYouListId) => `/employee/for-you/${FOR_YOU_LISTS.find((l) => l.id === id)!.slug}`;

export const forYouListBySlug = (slug: string) => FOR_YOU_LISTS.find((l) => l.slug === slug);
