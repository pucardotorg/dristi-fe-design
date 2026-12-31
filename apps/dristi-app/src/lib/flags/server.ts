/**
 * The flags, read on the server at request time. Only server code (layouts, pages, route
 * handlers) may call these: `FF_ALPHA_RELEASE` has no `NEXT_PUBLIC_` prefix, so the
 * browser never sees it. Client components read the flags through `useFlag()` from
 * `@/components/flags/flags-provider`, which the root layout fills from `getFlags()`.
 *
 * Read per call, never cached, so the same build follows whatever the deployment sets.
 */

import { notFound } from "next/navigation";

import type { FlagName } from "./flags";
import { resolveFlags, type Flags } from "./resolve";

export function getFlags(): Flags {
  return resolveFlags({ FF_ALPHA_RELEASE: process.env.FF_ALPHA_RELEASE });
}

export function getFlag(name: FlagName): boolean {
  return getFlags()[name];
}

/**
 * For a route's layout or page: answer "not found" when the feature is off, so a typed or
 * saved address cannot reach a screen its menu entry no longer shows.
 */
export function requireFlag(name: FlagName): void {
  if (!getFlag(name)) notFound();
}
