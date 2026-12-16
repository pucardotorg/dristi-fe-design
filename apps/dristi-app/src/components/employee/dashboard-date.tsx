import { cn } from "@/lib/utils";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * The advocate home's big date (month above, the day in a white box, weekday below,
 * a hairline after), drawn still for the court dashboard (owner, 2026-12-16). The
 * dashboard reads today only, so it has no arrows, scrubber or calendar to move it.
 * Desktop only, as on the advocate side; smaller screens keep the date in the subtitle.
 * Hidden from screen readers: the subtitle still says the date to them.
 * Read in UTC, as `formatDay` does, so the two never disagree.
 */
export function DashboardDate({ today, className }: { today: number; className?: string }) {
  const date = new Date(today);
  const day = date.getUTCDate();
  const month = `${MONTHS[date.getUTCMonth()]}, ${date.getUTCFullYear()}`;
  const weekday = WEEKDAYS[date.getUTCDay()];

  return (
    <div aria-hidden="true" className={cn("hidden shrink-0 items-start lg:flex", className)}>
      <div className="flex flex-col items-center">
        {/* ds-typography-allow: matches the advocate home's month line, a step under caption (11px). */}
        <p className="text-[0.6875rem] leading-4 font-semibold tracking-wide text-brand-muted-foreground uppercase">
          {month}
        </p>
        <div className="mt-2 flex h-18 w-20 items-center justify-center rounded-xl border border-hairline bg-card text-brand-muted-foreground">
          {/* ds-typography-allow: matches the advocate home's lead date (56px). */}
          <span className="text-[3.5rem] leading-none font-semibold tracking-tight tabular-nums">
            {String(day).padStart(2, "0")}
          </span>
        </div>
        <p className="mt-1 flex h-8 items-center text-body-compact">
          {weekday}
        </p>
      </div>
      <span className="mt-6 ml-16 h-18 w-px bg-hairline" />
    </div>
  );
}
