import type { CmsSlug } from "./types";

export type CmsPageLink = {
  slug: CmsSlug;
  href: string;
};

/**
 * The CMS pages the app serves, in the order their links appear. A new page is a slug in
 * `CmsSlug`, a route that renders `CmsContentPage`, and a row here.
 */
export const CMS_PAGES: readonly CmsPageLink[] = [
  { slug: "terms", href: "/terms" },
  { slug: "privacy", href: "/privacy" },
  { slug: "support", href: "/support" },
];
