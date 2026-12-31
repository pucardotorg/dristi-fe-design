"use client";

import * as React from "react";

import type { FlagName } from "@/lib/flags/flags";
import { FLAGS_OFF, type Flags } from "@/lib/flags/resolve";

/**
 * Hands the flags the root layout read on the server (`getFlags()`) to client components.
 * The value is fixed for the page load: a flag changed on the server applies on the next
 * load (issue #94).
 */
const FlagsContext = React.createContext<Flags>(FLAGS_OFF);

export function FlagsProvider({ flags, children }: { flags: Flags; children: React.ReactNode }) {
  return <FlagsContext.Provider value={flags}>{children}</FlagsContext.Provider>;
}

/**
 * Whether a feature is on. Outside the provider (a test render, a portal mounted before
 * the root) every flag is off, the real user's view, rather than showing an unfinished
 * feature by accident.
 */
export function useFlag(name: FlagName): boolean {
  return React.useContext(FlagsContext)[name];
}

/** Every flag at once, for a list filtered with `shownBy` (`@/lib/flags/resolve`). */
export function useFlags(): Flags {
  return React.useContext(FlagsContext);
}
