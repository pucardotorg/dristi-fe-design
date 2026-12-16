# Tremor Raw, on Dristi's foundations

Dashboard components copied from [Tremor Raw](https://github.com/tremorlabs/tremor)
(Apache-2.0, `LICENSE`), for the role dashboards at `/employee` (owner, 2026-12-15: "use a
dashboard-specific UI library … ignore the DS rule for now but use the DS foundation").

Ported by `port-tremor.py` (session scratchpad) and then by hand:

- **Colours are the app's tokens.** Tremor's grey, blue and status palette classes map to
  the DS semantic tokens (`card`, `foreground`, `muted-foreground`, `hairline`, `track`,
  `primary`, `success` / `warning` / `destructive` and their `-muted` fills). `dark:` colour
  classes are removed: the tokens switch with the theme. The chart palette is the DS
  `chart-1` … `chart-5`, then status solids and a neutral (`utils.ts`).
- **No new dependencies.** `@radix-ui/react-*` → the app's `radix-ui`; `@remixicon/react`
  → `lucide-react`; `tailwind-variants` → the small shim in `tv.ts`.
- **Recharts 3** (Tremor targets 2): tooltip labels are coerced to strings; the donut's
  `activeIndex` highlight is dropped.

Not DS primitives and not synced from the DS: a design exploration in the design repo.
- **Text sizes are DS roles.** `text-xs` → `text-caption`, `text-sm` → `text-body-compact`;
  `cx` is the app's `cn`, whose merge knows those roles are sizes (plain `twMerge` dropped
  them beside a text colour). Axis ticks take the caption role and muted ink from the chart
  root, as Recharts 3 does not pass Tremor's axis class to the tick text.
- **Small fixes.** Unique React keys inside `AreaChart`'s per-series fragment; legends keep
  the categories' order (`itemSorter={null}`); `BarChart`'s `intervalType` also takes a
  number, to show every category label.
- **Left out:** `Tracker` (its raw pixel radii fail the token gate; nothing uses it yet).
