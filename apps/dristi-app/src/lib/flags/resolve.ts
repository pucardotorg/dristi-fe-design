/**
 * How flag values are worked out from the environment. The list of flags is in
 * `./flags.ts`; this file rarely changes when a flag is added or removed.
 */

import { FLAGS, type FlagName } from "./flags";

export type Flags = Readonly<Record<FlagName, boolean>>;

/** The server environment the flags are worked out from. */
export type FlagEnv = { FF_ALPHA_RELEASE?: string };

/**
 * Whether an env value means on. Only "true" does, in any case and ignoring spaces:
 * `.env.example` documents "true", and the release notes write "True".
 */
export function isOn(raw: string | undefined): boolean {
  return raw?.trim().toLowerCase() === "true";
}

/** Every flag's value for this environment. Unset or unreadable means off. */
export function resolveFlags(env: FlagEnv): Flags {
  const alphaRelease = isOn(env.FF_ALPHA_RELEASE);
  const names = Object.keys(FLAGS) as FlagName[]; // the keys of FLAGS, typed by FlagName
  return Object.fromEntries(
    names.map((name) => {
      const { source } = FLAGS[name];
      return [name, source === "on" || (source === "alpha-release" && alphaRelease)];
    }),
  ) as Flags; // built from every FlagName above, so no flag is missing
}

/**
 * Every alpha-release flag off: what a real user sees, and the answer outside the provider.
 * A flag released everywhere (source `on`) stays on here too.
 */
export const FLAGS_OFF: Flags = resolveFlags({});

/** The entries whose feature is on, in order. An entry that names no flag always shows. */
export function shownBy<T extends { flag?: FlagName }>(items: readonly T[], flags: Flags): T[] {
  return items.filter((item) => !item.flag || flags[item.flag]);
}
