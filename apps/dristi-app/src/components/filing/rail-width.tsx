"use client";

/**
 * The docked document rail's width, set by dragging its left edge (owner, 2026-12-02).
 *
 * The form is what is being typed into, so it is protected: the rail never grows past
 * the point where the form column would drop below `FORM_MIN`, and it never shrinks
 * below `RAIL_MIN`, under which the page is too small to be worth showing (collapsing to
 * the strip is the move then). The limit is worked out from the window as it is now, so
 * a narrowing window narrows the rail, never the form. The width is this browser's (a UI
 * preference), shared by the source panel and the documents rail.
 */

import * as React from "react";
import { useTranslations } from "next-intl";

import {
  removeLocalStorageValue,
  useLocalStorageValue,
  writeLocalStorageValue,
} from "@/hooks/use-local-storage-value";
import { cn } from "@/lib/utils";

const WIDTH_KEY = "dristi.filing.railWidth";
/** Below this the page is too small to read; collapse instead. */
export const RAIL_MIN = 320;
/** The form column's floor: two-column field rows and their margins stay whole. */
const FORM_MIN = 640;
const KEY_STEP = 16;

/** The widest the rail may be with the window as it is: whatever leaves the form its floor. */
function railMax(): number {
  if (typeof window === "undefined") return RAIL_MIN;
  const formLeft = document.querySelector("main")?.getBoundingClientRect().left ?? 0;
  return Math.max(RAIL_MIN, window.innerWidth - formLeft - FORM_MIN);
}

function useWindowWidth(): number {
  const [width, setWidth] = React.useState(() =>
    typeof window === "undefined" ? 0 : window.innerWidth,
  );
  React.useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
}

/**
 * The rail's width in pixels, or `null` for the default (`--source-panel-w`), and the
 * handle that sets it.
 */
export function useRailWidth(): { width: number | null; handle: React.ReactNode } {
  const saved = Number(useLocalStorageValue(WIDTH_KEY)) || null;
  // Re-read on resize so the clamp follows the window.
  useWindowWidth();
  const max = railMax();
  const width = saved ? Math.min(max, Math.max(RAIL_MIN, saved)) : null;
  return {
    width,
    handle: <RailResizeHandle width={width} max={max} />,
  };
}

function RailResizeHandle({ width, max }: { width: number | null; max: number }) {
  const t = useTranslations();
  const drag = React.useRef<{ x: number; start: number } | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);

  // The rail's actual width, for the default case and for screen readers.
  const [measured, setMeasured] = React.useState<number>(RAIL_MIN);
  React.useEffect(() => {
    const rail = ref.current?.parentElement;
    if (!rail) return;
    const observer = new ResizeObserver(([entry]) => setMeasured(entry.contentRect.width));
    observer.observe(rail);
    return () => observer.disconnect();
  }, []);
  const current = () => width ?? measured;
  const set = (w: number) =>
    writeLocalStorageValue(
      WIDTH_KEY,
      String(Math.round(Math.min(railMax(), Math.max(RAIL_MIN, w)))),
    );

  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      aria-label={t("railWidth_resize")}
      aria-valuemin={RAIL_MIN}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(current())}
      tabIndex={0}
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // A pointer the browser no longer tracks: drag without capture.
        }
        drag.current = { x: e.clientX, start: current() };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        // Dragging left widens the rail: it sits on the right of the screen.
        set(drag.current.start + (drag.current.x - e.clientX));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onDoubleClick={() => removeLocalStorageValue(WIDTH_KEY)}
      onKeyDown={(e) => {
        const steps: Record<string, number> = {
          ArrowLeft: current() + KEY_STEP,
          ArrowRight: current() - KEY_STEP,
          Home: RAIL_MIN,
          End: railMax(),
        };
        if (!(e.key in steps)) return;
        e.preventDefault();
        set(steps[e.key]);
      }}
      className={cn(
        // Inside the rail's edge: the rail scrolls, and a handle half outside it is clipped.
        "group/handle absolute inset-y-0 left-0 z-20 flex w-3 cursor-col-resize touch-none justify-start outline-none",
        // A finger needs more to hold than a pointer does.
        "pointer-coarse:w-11",
      )}
    >
      <span
        aria-hidden
        className="h-full w-0.5 bg-transparent transition-colors group-hover/handle:bg-ring group-focus-visible/handle:bg-ring group-active/handle:bg-ring"
      />
    </div>
  );
}
