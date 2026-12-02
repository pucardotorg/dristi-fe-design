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
 * scroll to pan, the toolbar's buttons, and the keyboard on the focused page (+ − 0 and
 * the arrow keys).
 */

import * as React from "react";
import {
  ArrowUpRightIcon,
  GalleryVerticalIcon,
  MinusIcon,
  MoveHorizontalIcon,
  PlusIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type View = { scale: number; x: number; y: number };
type Size = { w: number; h: number };

/** How far past fit width the page may zoom. */
const MAX_ZOOM = 5;
const STEP = 1.5;
const PAN_STEP = 60;

const PAGE_TOP = 16;
/** Between stacked pages, in page pixels. */
const PAGE_GAP = 32;
/** The canvas dots' spacing, in screen pixels: fixed, so zooming never swells them. */
const DOT = 16;

/** Keep the page over the frame: centred across and near the top when smaller than it, never pulled off an edge. */
function clamp(view: View, box: Size, page: Size): View {
  const w = page.w * view.scale;
  const h = page.h * view.scale;
  const x = w <= box.w ? (box.w - w) / 2 : Math.min(0, Math.max(box.w - w, view.x));
  // A page shorter than the frame sits near its top, as a document does, not mid-air.
  const y =
    h <= box.h ? Math.min(PAGE_TOP, (box.h - h) / 2) : Math.min(0, Math.max(box.h - h, view.y));
  return { scale: view.scale, x, y };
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
  const { known, loaded, page, tops } = React.useMemo(() => {
    const known = sizes.filter((z): z is Size => z !== null);
    const loaded = pages.length > 0 && known.length === pages.length;
    const page: Size | null = loaded
      ? {
          w: Math.max(...known.map((z) => z.w)),
          h: known.reduce((sum, z) => sum + z.h, 0) + PAGE_GAP * (known.length - 1),
        }
      : null;
    /** Where each page starts down the stack, in page pixels. */
    const tops: number[] = [];
    if (loaded) {
      known.forEach((z, i) => tops.push(i === 0 ? 0 : tops[i - 1] + known[i - 1].h + PAGE_GAP));
    }
    return { known, loaded, page, tops };
  }, [sizes, pages.length]);
  /** The file is not an image the browser can draw (a damaged upload). */
  const [broken, setBroken] = React.useState(false);
  /** Where the person has moved the page to; `null` is the resting fit. */
  const [moved, setMoved] = React.useState<View | null>(null);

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

  /** Fit width: the page as wide as the frame, from its top. */
  const fitScale = box && page ? box.w / page.w : 1;
  const minScale = box && page ? Math.min(fitScale, box.h / page.h) : 1;
  /** The view on screen: the person's own, kept inside the frame as it resizes, or the fit. */
  const settle = React.useCallback(
    (m: View | null): View | null =>
      box && page ? clamp(m ?? { scale: fitScale, x: 0, y: 0 }, box, page) : null,
    [box, page, fitScale],
  );
  const view = settle(moved);
  const fit = () => setMoved(null);
  /** Every page at once: the stack fitted inside the frame. */
  const fitAll = () =>
    box && page ? setMoved(clamp({ scale: minScale, x: 0, y: 0 }, box, page)) : undefined;

  /** Zoom to a scale (or by a factor of the current one) around a point, the centre by default. */
  const zoom = React.useCallback(
    (to: (scale: number) => number, at?: { x: number; y: number }) => {
      if (!box || !page) return;
      setMoved((m) => {
        const v = settle(m);
        if (!v) return m;
        const next = Math.min(fitScale * MAX_ZOOM, Math.max(minScale, to(v.scale)));
        const px = at?.x ?? box.w / 2;
        const py = at?.y ?? box.h / 2;
        const ratio = next / v.scale;
        return clamp(
          { scale: next, x: px - (px - v.x) * ratio, y: py - (py - v.y) * ratio },
          box,
          page,
        );
      });
    },
    [box, page, fitScale, minScale, settle],
  );
  const zoomTo = (scale: number, at?: { x: number; y: number }) => zoom(() => scale, at);
  const zoomBy = React.useCallback(
    (factor: number, at?: { x: number; y: number }) => zoom((s) => s * factor, at),
    [zoom],
  );

  const panBy = React.useCallback(
    (dx: number, dy: number) => {
      if (!box || !page) return;
      setMoved((m) => {
        const v = settle(m);
        return v ? clamp({ ...v, x: v.x + dx, y: v.y + dy }, box, page) : m;
      });
    },
    [box, page, settle],
  );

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
    if (view.scale > fitScale * 1.05) fit();
    else zoomTo(fitScale * 2.5, at);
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

  const percent = view ? Math.round((view.scale / fitScale) * 100) : 100;
  const atFit = !view || Math.abs(view.scale - fitScale) < 0.01;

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
            view && page
              ? {
                  width: page.w,
                  height: page.h,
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
                loaded && page
                  ? {
                      top: tops[i],
                      left: (page.w - known[i].w) / 2,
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

      {pages.length > 1 && view ? (
        <p className="pointer-events-none absolute top-3 left-3 rounded-full border border-hairline bg-card px-2.5 py-1 text-caption font-medium text-muted-foreground tabular-nums shadow-overlay">
          {/* All of them in view: the count; otherwise the page under the middle. */}
          {page && box && page.h * view.scale <= box.h + 1
            ? t("zoomablePreview_pageCount", { count: String(pages.length) })
            : t("zoomablePreview_pageOf", {
                page: String(currentPage(tops, (box ? box.h / 2 : 0) - view.y, view.scale) + 1),
                count: String(pages.length),
              })}
        </p>
      ) : null}

      {/* The tools ride the page, not the panel's foot, so they are next to what they act on. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-hairline bg-card p-1 shadow-overlay">
          <ToolButton
            label={t("zoomablePreview_zoomOut")}
            disabled={!view || view.scale <= minScale + 0.001}
            onClick={() => zoomBy(1 / STEP)}
          >
            <MinusIcon aria-hidden />
          </ToolButton>
          <span
            aria-live="polite"
            className="min-w-12 text-center text-caption font-medium text-muted-foreground tabular-nums"
          >
            {percent}%
          </span>
          <ToolButton
            label={t("zoomablePreview_zoomIn")}
            disabled={!view || view.scale >= fitScale * MAX_ZOOM - 0.001}
            onClick={() => zoomBy(STEP)}
          >
            <PlusIcon aria-hidden />
          </ToolButton>
          <ToolButton label={t("zoomablePreview_fitWidth")} disabled={atFit} onClick={fit}>
            <MoveHorizontalIcon aria-hidden />
          </ToolButton>
          {/* Only when the stack is taller than the frame: otherwise fit width shows it all. */}
          {page && box && minScale < fitScale - 0.001 ? (
            <ToolButton
              label={
                pages.length > 1
                  ? t("zoomablePreview_fitAllPages")
                  : t("zoomablePreview_fitWholePage")
              }
              disabled={!!view && Math.abs(view.scale - minScale) < 0.001}
              onClick={fitAll}
            >
              <GalleryVerticalIcon aria-hidden />
            </ToolButton>
          ) : null}
          {fileUrl ? (
            <>
              <span aria-hidden className="mx-1 h-5 w-px bg-hairline" />
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button asChild variant="ghost" size="icon" className="rounded-full">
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

/** Which page the frame's middle is on, from where each page starts. */
function currentPage(tops: number[], screenY: number, scale: number): number {
  const y = screenY / scale;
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
  children,
}: {
  label: string;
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
          size="icon"
          className="rounded-full"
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
