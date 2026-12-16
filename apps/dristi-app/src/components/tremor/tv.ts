import { cx } from "./utils";

/**
 * The small part of `tailwind-variants` the Tremor components use (base, slots, variants,
 * defaultVariants), so the port adds no dependency. Variant values may be classes or, with
 * slots, an object of classes per slot.
 */
type ClassValue = string | string[];
type SlotMap = Record<string, ClassValue>;
type Config = {
  base?: ClassValue;
  slots?: SlotMap;
  variants?: Record<string, Record<string, ClassValue | SlotMap>>;
  defaultVariants?: Record<string, string>;
};

type VariantArgs<C extends Config> = { [K in keyof C["variants"]]?: keyof C["variants"][K] | null } & { class?: string; className?: string };

type Result<C extends Config> = C["slots"] extends SlotMap
  ? (props?: VariantArgs<C>) => { [S in keyof C["slots"]]: (extra?: { class?: string; className?: string }) => string }
  : (props?: VariantArgs<C>) => string;

export function tv<const C extends Config>(config: C): Result<C> {
  const pick = (props: Record<string, unknown> = {}) =>
    Object.entries(config.variants ?? {}).map(([name, options]) => {
      const chosen = (props[name] ?? config.defaultVariants?.[name]) as string | undefined;
      return chosen === undefined ? undefined : options[chosen];
    });
  const flat = (v: ClassValue | undefined) => (Array.isArray(v) ? v.join(" ") : (v ?? ""));
  if (config.slots) {
    return ((props: Record<string, unknown> = {}) => {
      const chosen = pick(props);
      return Object.fromEntries(
        Object.keys(config.slots!).map((slot) => [
          slot,
          (extra?: { class?: string; className?: string }) =>
            cx(flat(config.slots![slot]), ...chosen.map((c) => (c && typeof c === "object" && !Array.isArray(c) ? flat((c as SlotMap)[slot]) : "")), extra?.class, extra?.className),
        ]),
      );
    }) as Result<C>;
  }
  return ((props: Record<string, unknown> = {}) =>
    cx(flat(config.base), ...pick(props).map((c) => flat(c as ClassValue)), props.class as string, props.className as string)) as Result<C>;
}

export type VariantProps<F> = F extends (props?: infer P) => unknown ? Omit<NonNullable<P>, "class" | "className"> : never;
