"use client";

/**
 * A document page to read small print from while typing it into the form.
 *
 * The rail beside the form is too narrow to read a cheque number or an IFSC at fit width,
 * so the page zooms and pans in place, and stays where it was left: the filer zooms onto
 * the MICR line, moves to the field and types, and the view has not moved (owner,
 * 2026-12-02). A hover magnifier was considered and rejected for exactly that reason: it
 * vanishes the moment the pointer goes to the field, and hover is no gesture at all on
 * the phones and tablets e-filing is mostly done on.
 *
 * Every way in reaches the same view: pinch and drag on touch, double-tap or double-click
 * to zoom onto a spot (again to fit), a trackpad pinch or Ctrl+scroll on desktop, plain
 * scroll to pan, the toolbar's buttons, and the keyboard on the focused page (+ − 0, the
 * arrow keys, Page Up and Page Down).
 *
 * At Fit the page sits whole inside a 24px inset, centred both ways, and it refits as the
 * panel resizes until the person zooms or pans (owner, 2026-12-03). The floating pills
 * never cover a fitted page: the inset under it is the zoom pill's height plus a gap, and
 * over it the page pill's when there is one. A zoomed page passes under them, and can
 * always be moved clear of them. The zoom tools are a
 * small pill floating on the canvas (the panel's earlier look, which the owner kept); its
 * readout is the real zoom (rendered pixels per source pixel). Page controls appear only
 * for more than one page, in a matching pill at the top corner.
 */

import * as React from "react";
import {
  ArrowUpRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MinusIcon,
  PlusIcon,
  ShrinkIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type View = { scale: number; x: number; y: number };
type Size = { w: number; h: number };

/** The most the page zooms to: 400% of its own pixels, or four times its fit. */
const MAX_REAL = 4;
const STEP = 1.25;
const PAN_STEP = 48;
/** The margin round the page at Fit, and the most a panned page leaves at an edge. */
const INSET = 24;
/** The pills' distance from the frame's edge (`top-3`, `bottom-3`). */
const PILL_OFFSET = 12;
/** A fitted page's distance from a pill. */
const PILL_GAP = 12;
/** Between stacked pages, in page pixels. */
const PAGE_GAP = 32;
/** The canvas dots' spacing, in screen pixels: fixed, so zooming never swells them. */
const DOT = 16;

/** A small raised pill floating on the canvas: one object, its controls inside. */
const PILL =
  "flex items-center gap-0.5 rounded-full border border-hairline bg-card p-1 shadow-raised";
/** The pill's readout (the zoom, the page): a value, so foreground, with steady digits. */
const READOUT = "min-w-12 px-1 text-center text-body-compact text-foreground tabular-nums";
/** The page pill is a counter more than a control, so it sits smaller and tighter than the
 *  zoom pill (owner, 2026-12-11); on a phone its buttons keep 44px targets. */
const PAGE_PILL =
  "flex items-center rounded-full border border-hairline bg-card p-0.5 shadow-raised";
const PAGE_READOUT = "min-w-9 text-center text-body-compact text-foreground tabular-nums";

/** Each page's place down the stack, in page pixels. */
type Geometry = { width: number; tops: number[]; heights: number[] };

/** The inset above and below the page, which makes room for the pills. */
type Pad = { top: number; bottom: number };

/** Fit page `i` whole inside the inset, centred both ways within it. */
function fitView(box: Size, geo: Geometry, i: number, pad: Pad): View {
  const h = geo.heights[i] ?? geo.heights[0];
  const room = box.h - pad.top - pad.bottom;
  const scale = Math.max(0.01, Math.min((box.w - 2 * INSET) / geo.width, room / h));
  return {
    scale,
    x: (box.w - geo.width * scale) / 2,
    y: pad.top + (room - h * scale) / 2 - (geo.tops[i] ?? 0) * scale,
  };
}

/**
 * Keep the stack over the frame: centred on an axis where it fits inside the inset,
 * otherwise never pulled more than the inset off an edge. The shortest page may still be
 * centred, so a fitted page is never pushed off its centre.
 */
function clamp(view: View, box: Size, geo: Geometry, pad: Pad): View {
  const s = view.scale;
  const w = geo.width * s;
  const h = (geo.tops[geo.tops.length - 1] + geo.heights[geo.heights.length - 1]) * s;
  const shortest = Math.min(...geo.heights) * s;
  const mX = Math.max(INSET, (box.w - w) / 2);
  const loX = box.w - w - mX;
  const x = loX > mX ? (loX + mX) / 2 : Math.min(mX, Math.max(loX, view.x));
  // Vertically the inset is uneven (the pills'), so the margins are each side's own.
  const slack = Math.max(0, (box.h - pad.top - pad.bottom - shortest) / 2);
  const hiY = pad.top + slack;
  const loY = box.h - h - pad.bottom - slack;
  const y = loY > hiY ? (loY + hiY) / 2 : Math.min(hiY, Math.max(loY, view.y));
  return { scale: s, x, y };
}

export function ZoomablePreview({
  pages,
  alt,
  fileUrl,
  className,
}: {
  /** Each page as an image, in order: one for a photo, every page for a PDF. */
  pages: string[];
  alt: string;
  /** The original file, opened in a new tab from the toolbar. */
  fileUrl?: string | null;
  className?: string;
}) {
  const t = useTranslations();
  const frame = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState<Size | null>(null);
  /** Each page's natural size as it loads; the stack is measured once all are in. */
  const [sizes, setSizes] = React.useState<(Size | null)[]>(() => pages.map(() => null));
  const { known, loaded, geo } = React.useMemo(() => {
    const known = sizes.filter((z): z is Size => z !== null);
    const loaded = pages.length > 0 && known.length === pages.length;
    if (!loaded) return { known, loaded, geo: null };
    const width = Math.max(...known.map((z) => z.w));
    const tops: number[] = [];
    known.forEach((z, i) => tops.push(i === 0 ? 0 : tops[i - 1] + known[i - 1].h + PAGE_GAP));
    const geo: Geometry = { width, tops, heights: known.map((z) => z.h) };
    return { known, loaded, geo };
  }, [sizes, pages.length]);
  /** The file is not an image the browser can draw (a damaged upload). */
  const [broken, setBroken] = React.useState(false);
  /** Where the person has moved the page to; `null` is the resting fit. */
  const [moved, setMoved] = React.useState<View | null>(null);
  /** The page a resting fit shows. */
  const [fitPage, setFitPage] = React.useState(0);
  /** The zoom pill's height, measured: it grows to 44px buttons on a phone. */
  const pill = React.useRef<HTMLDivElement>(null);
  const [pillH, setPillH] = React.useState(0);
  /** The page pill's height, measured the same way: it is smaller than the zoom pill. */
  const [pagePillH, setPagePillH] = React.useState(0);
  const pagePill = React.useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() => setPagePillH(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const many = pages.length > 1;
  const reserve = (h: number) => (h ? PILL_OFFSET + h + PILL_GAP : INSET);
  const padTop = many ? reserve(pagePillH) : INSET;
  const padBottom = reserve(pillH);
  const pad = React.useMemo<Pad>(() => ({ top: padTop, bottom: padBottom }), [padTop, padBottom]);

  // The frame's size follows the rail and the sheet, so it is measured, not assumed.
  React.useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setBox({ w: width, h: height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    const el = pill.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setPillH(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fitOf = React.useCallback(
    (i: number) => (box && geo ? fitView(box, geo, i, pad) : null),
    [box, geo, pad],
  );
  const fitScale = fitOf(fitPage)?.scale ?? 1;
  const total = geo ? geo.tops[geo.tops.length - 1] + geo.heights[geo.heights.length - 1] : 0;
  /** Smallest: the whole stack inside the inset, or the fit if that is smaller. */
  const minScale =
    box && geo
      ? Math.min(fitScale, (box.w - 2 * INSET) / geo.width, (box.h - pad.top - pad.bottom) / total)
      : 1;
  const maxScale = Math.max(MAX_REAL, fitScale * 4);
  /** The view on screen: the person's own, kept inside the frame as it resizes, or the fit. */
  const settle = React.useCallback(
    (m: View | null): View | null =>
      box && geo ? (m ? clamp(m, box, geo, pad) : fitView(box, geo, fitPage, pad)) : null,
    [box, geo, fitPage, pad],
  );
  const view = settle(moved);
  const fit = () => setMoved(null);

  /** Zoom to a scale (or by a factor of the current one) around a point, the centre by default. */
  const zoom = React.useCallback(
    (to: (scale: number) => number, at?: { x: number; y: number }) => {
      if (!box || !geo) return;
      setMoved((m) => {
        const v = settle(m);
        if (!v) return m;
        const next = Math.min(maxScale, Math.max(minScale, to(v.scale)));
        const px = at?.x ?? box.w / 2;
        const py = at?.y ?? box.h / 2;
        const ratio = next / v.scale;
        return clamp(
          { scale: next, x: px - (px - v.x) * ratio, y: py - (py - v.y) * ratio },
          box,
          geo,
          pad,
        );
      });
    },
    [box, geo, pad, maxScale, minScale, settle],
  );
  const zoomTo = (scale: number, at?: { x: number; y: number }) => zoom(() => scale, at);
  const zoomBy = React.useCallback(
    (factor: number, at?: { x: number; y: number }) => zoom((s) => s * factor, at),
    [zoom],
  );

  const panBy = React.useCallback(
    (dx: number, dy: number) => {
      if (!box || !geo) return;
      setMoved((m) => {
        const v = settle(m);
        return v ? clamp({ ...v, x: v.x + dx, y: v.y + dy }, box, geo, pad) : m;
      });
    },
    [box, geo, pad, settle],
  );

  /** The page under the frame's middle. */
  const current = view && box && geo ? currentPage(geo.tops, (box.h / 2 - view.y) / view.scale) : 0;
  /** Go to a page: fitted if the view was resting, at its top if zoomed in. */
  const goPage = (i: number) => {
    if (!box || !geo) return;
    const to = Math.max(0, Math.min(pages.length - 1, i));
    if (!moved) {
      setFitPage(to);
      return;
    }
    setMoved(clamp({ ...moved, y: pad.top - geo.tops[to] * moved.scale }, box, geo, pad));
  };

  const local = (clientX: number, clientY: number) => {
    const r = frame.current?.getBoundingClientRect();
    return { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) };
  };

  /* ── pointers: one drags, two pinch ── */
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const pinch = React.useRef<{ dist: number; scale: number } | null>(null);
  const lastTap = React.useRef(0);

  const toggleZoomAt = (at: { x: number; y: number }) => {
    if (!view) return;
    if (moved) fit();
    else zoomTo(fitScale * 2, at);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // A pointer the browser no longer tracks: drag without capture.
    }
    pointers.current.set(e.pointerId, local(e.clientX, e.clientY));
    if (pointers.current.size === 2 && view) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale };
    }
    // Double-tap on touch, where `dblclick` is not reliable.
    if (e.pointerType === "touch" && pointers.current.size === 1) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        toggleZoomAt(local(e.clientX, e.clientY));
        lastTap.current = 0;
      } else lastTap.current = now;
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const at = local(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, at);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoomTo(pinch.current.scale * (dist / pinch.current.dist), {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      });
      return;
    }
    if (pointers.current.size === 1) panBy(at.x - prev.x, at.y - prev.y);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  // Wheel needs a non-passive listener to keep the page from scrolling under it.
  React.useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        // A trackpad pinch arrives as Ctrl+wheel.
        const r = el.getBoundingClientRect();
        zoomBy(Math.exp(-e.deltaY / 200), { x: e.clientX - r.left, y: e.clientY - r.top });
      } else panBy(-e.deltaX, -e.deltaY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy, panBy]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!view) return;
    const keys: Record<string, () => void> = {
      "+": () => zoomBy(STEP),
      "=": () => zoomBy(STEP),
      "-": () => zoomBy(1 / STEP),
      "0": fit,
      PageDown: () => goPage(current + 1),
      PageUp: () => goPage(current - 1),
      ArrowLeft: () => panBy(PAN_STEP, 0),
      ArrowRight: () => panBy(-PAN_STEP, 0),
      ArrowUp: () => panBy(0, PAN_STEP),
      ArrowDown: () => panBy(0, -PAN_STEP),
    };
    const act = keys[e.key];
    if (!act) return;
    e.preventDefault();
    act();
  };

  // The real zoom: rendered pixels per source pixel, so Fit reads what it is.
  const percent = view ? Math.round(view.scale * 100) : null;
  const atFit = !moved;

  return (
    <div className={cn("relative min-h-0 overflow-hidden bg-surface-sunken", className)}>
      <div
        ref={frame}
        role="img"
        aria-label={t("zoomablePreview_pageLabel", { name: alt })}
        aria-roledescription={t("zoomablePreview_zoomablePage")}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          if (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType === "touch") {
            return;
          }
          toggleZoomAt(local(e.clientX, e.clientY));
        }}
        /* A dotted canvas: it says the surface moves, and the dots move with the page
           so panning reads as moving through it, not paper sliding over a table. */
        style={{
          backgroundImage: "radial-gradient(circle, var(--color-hairline) 1px, transparent 1.5px)",
          backgroundSize: `${DOT}px ${DOT}px`,
          backgroundPosition: view ? `${view.x % DOT}px ${view.y % DOT}px` : undefined,
        }}
        className="absolute inset-0 cursor-grab touch-none outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:cursor-grabbing"
      >
        <div
          style={
            view && geo
              ? {
                  width: geo.width,
                  height: total,
                  transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
                }
              : { opacity: 0 }
          }
          className="absolute top-0 left-0 origin-top-left"
        >
          {pages.map((src, i) => (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              key={src}
              src={src}
              alt=""
              draggable={false}
              onError={() => setBroken(true)}
              onLoad={(e) => {
                const size = {
                  w: e.currentTarget.naturalWidth || 1,
                  h: e.currentTarget.naturalHeight || 1,
                };
                setSizes((all) => all.map((z, n) => (n === i ? size : z)));
              }}
              style={
                loaded && geo
                  ? {
                      top: geo.tops[i],
                      left: (geo.width - known[i].w) / 2,
                      width: known[i].w,
                      height: known[i].h,
                    }
                  : undefined
              }
              className="absolute max-w-none bg-card shadow-raised"
            />
          ))}
        </div>
      </div>

      {broken ? (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-body-compact text-muted-foreground">
          {t("sourcePanel_noPreviewForThisFileType")}
        </p>
      ) : null}

      {/* Pages, only when there are several: a pill of its own at the page's top corner. */}
      {many && view ? (
        <div
          role="group"
          aria-label={t("zoomablePreview_pages")}
          ref={pagePill}
          className={cn(PAGE_PILL, "absolute top-3 left-3")}
        >
          <ToolButton
            compact
            label={t("zoomablePreview_previousPage")}
            disabled={current === 0}
            onClick={() => goPage(current - 1)}
          >
            <ChevronLeftIcon aria-hidden />
          </ToolButton>
          <span aria-live="polite" className={PAGE_READOUT}>
            {t("zoomablePreview_pageOfShort", {
              page: String(current + 1),
              count: String(pages.length),
            })}
          </span>
          <ToolButton
            compact
            label={t("zoomablePreview_nextPage")}
            disabled={current >= pages.length - 1}
            onClick={() => goPage(current + 1)}
          >
            <ChevronRightIcon aria-hidden />
          </ToolButton>
        </div>
      ) : null}

      {/* The zoom rides the page, not the panel's foot, so it is next to what it acts on. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
        <div
          ref={pill}
          role="group"
          aria-label={t("zoomablePreview_zoom")}
          className={cn(PILL, "pointer-events-auto")}
        >
          <ToolButton
            label={t("zoomablePreview_zoomOut")}
            disabled={!view || view.scale <= minScale + 0.001}
            onClick={() => zoomBy(1 / STEP)}
          >
            <MinusIcon aria-hidden />
          </ToolButton>
          <span aria-live="polite" className={READOUT}>
            {percent !== null ? `${percent}%` : ""}
          </span>
          <ToolButton
            label={t("zoomablePreview_zoomIn")}
            disabled={!view || view.scale >= maxScale - 0.001}
            onClick={() => zoomBy(STEP)}
          >
            <PlusIcon aria-hidden />
          </ToolButton>
          <ToolButton label={t("zoomablePreview_fit")} disabled={atFit} onClick={fit}>
            <ShrinkIcon aria-hidden />
          </ToolButton>
          {fileUrl ? (
            <>
              <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-hairline" />
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    asChild
                    variant="ghost"
                    size="icon"
                    className="rounded-full max-sm:size-11"
                  >
                    <a
                      href={fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t("zoomablePreview_openOriginal")}
                    >
                      <ArrowUpRightIcon aria-hidden />
                    </a>
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t("zoomablePreview_openOriginal")}</TooltipContent>
              </Tooltip>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Which page the frame's middle is on (`y` in page pixels), from where each page starts. */
function currentPage(tops: number[], y: number): number {
  let current = 0;
  tops.forEach((top, i) => {
    if (y >= top - PAGE_GAP / 2) current = i;
  });
  return current;
}

function ToolButton({
  label,
  disabled,
  onClick,
  compact,
  children,
}: {
  label: string;
  /** The page pill's smaller buttons. */
  compact?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={compact ? "icon-xs" : "icon"}
          className="rounded-full max-sm:size-11"
          aria-label={label}
          disabled={disabled}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
