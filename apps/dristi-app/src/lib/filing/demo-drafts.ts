/**
 * The demo filings the sandbox seeds into this browser's drafts store: the sample filings
 * (`sample-drafts.ts`) and the filings scrutiny returned (`scrutiny-demo.ts`). They stay in
 * the store when the app later runs against the backend, so the drafts store leaves them
 * out there. A real draft's id is its backend case id (a UUID), never one of these.
 *
 * No imports, so the store can use it without depending on the seeding code.
 */

const DEMO_DRAFT_PREFIXES = ["sample-draft-", "draft-scrutiny-"] as const;

/** Whether `id` names a draft the sandbox seeded. */
export function isDemoDraftId(id: string): boolean {
  return DEMO_DRAFT_PREFIXES.some((prefix) => id.startsWith(prefix));
}
