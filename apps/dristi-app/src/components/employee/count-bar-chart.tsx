"use client";

import type * as React from "react";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { formatCount } from "@/lib/employee/register-rows";
import { cn } from "@/lib/utils";

export type CountBar = {
  /** The axis label: "Oct", "8–14". */
  short: string;
  /** The full name, for the tooltip and the table: "Oct 2025", "8–14 days". */
  label: string;
  value: number;
  /** A period not over yet (this month so far): drawn lighter. */
  partial?: boolean;
};

/**
 * One series of counts as bars, on the DS chart primitive and its first series colour.
 *
 * Values are printed on the bars rather than left to the tooltip — the tooltip is a
 * pointer and keyboard extra (the DS `accessibilityLayer`), never the only way to read a
 * number. Every bar carries its value: labelling only some read as an arbitrary pick
 * (owner, 2026-10-11). A visually hidden table carries the same numbers for a screen
 * reader.
 *
 * Optional: a `target` drawn as a dashed line across the bars (the magistrate's monthly
 * judgment target), and a `partial` last bar drawn in the brand's muted fill with a solid
 * edge, so a month not over yet is not read as a low month. No key under the chart
 * (owner, 2026-11-15): the target is named in the panel's header, and the hidden table
 * names both for a screen reader.
 *
 * `plain` (owner, 2026-12-16, board 3 of the judgment card page): no axis or grid, as
 * every bar carries its number; the numbers sit inside the bar tops and the target line
 * runs behind the bars, named at its end, so a line can never cross a number.
 */
export function CountBarChart({
  title,
  unit,
  data,
  target = null,
  targetName = "Target",
  surface = "var(--color-card)",
  plain = false,
}: {
  /** What the chart shows; names its table and the chart region. */
  title: string;
  /** The counted thing, for the tooltip: "judgements", "cases". */
  unit: string;
  data: CountBar[];
  /** A level to draw across the bars; `null` for none. */
  target?: number | null;
  /** What the line is called in the hidden table: "Your target". */
  targetName?: string;
  /** The fill the chart sits on: each bar's number is ringed in it, so a target line
      passing behind a number never runs through it. */
  surface?: string;
  /** No axis or grid; numbers inside the bars; the target behind them, named at its end. */
  plain?: boolean;
}) {
  const config = {
    value: { label: unit.charAt(0).toUpperCase() + unit.slice(1), color: "var(--color-chart-1)" },
  } satisfies ChartConfig;
  const points = data.map((bar) => ({ ...bar, shown: formatCount(bar.value) }));

  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <ChartContainer config={config} className={cn("aspect-auto w-full", plain ? "h-48" : "h-56")}>
        <BarChart
          accessibilityLayer
          title={title}
          data={points}
          margin={plain ? { top: 8, right: target === null ? 4 : 56, left: 4, bottom: 0 } : { top: 24, right: 4, left: 0, bottom: 0 }}
        >
          {plain ? null : <CartesianGrid vertical={false} />}
          <XAxis
            dataKey="short"
            tickLine={false}
            axisLine={plain ? { stroke: "var(--color-hairline)" } : false}
            tick={plain ? { fill: "var(--color-muted-foreground)" } : undefined}
            tickMargin={8}
          />
          <YAxis
            width={48}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            tickFormatter={(value: number) => formatCount(value)}
            hide={plain}
          />
          <ChartTooltip
            cursor={false}
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  (payload?.[0]?.payload as CountBar | undefined)?.label ?? ""
                }
              />
            }
          />
          {target !== null ? (
            <ReferenceLine
              y={target}
              stroke="var(--color-foreground)"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              ifOverflow="extendDomain"
              /* Plain: under the bars (whose layer is 300), so only the gaps between them show it. */
              zIndex={plain ? 250 : undefined}
              label={plain ? (props) => <TargetName viewBox={props.viewBox} name={targetName} value={target} /> : undefined}
            />
          ) : null}
          <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {points.map((bar) => (
              <Cell
                key={bar.label}
                fill={bar.partial ? "var(--color-brand-muted)" : "var(--color-value)"}
                stroke={bar.partial ? "var(--color-value)" : "none"}
                strokeWidth={bar.partial ? 1.5 : 0}
              />
            ))}
            {plain ? (
              <LabelList dataKey="shown" content={(props) => <InsideValue {...props} partial={points[Number(props.index)]?.partial} />} />
            ) : (
              <LabelList
                dataKey="shown"
                position="top"
                offset={6}
                className="fill-foreground tabular-nums"
                stroke={surface}
                strokeWidth={4}
                paintOrder="stroke"
              />
            )}
          </Bar>
        </BarChart>
      </ChartContainer>
      {/* Hidden on a wrapper, not the table: a table cannot shrink below its content,
          so `sr-only` on the table itself still widened the page at a phone's width. */}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Period</th>
              <th scope="col">{config.value.label}</th>
              {target !== null ? <th scope="col">{targetName}</th> : null}
            </tr>
          </thead>
          <tbody>
            {data.map((bar) => (
              <tr key={bar.label}>
                <th scope="row">
                  {bar.label}
                  {bar.partial ? ", not over yet" : ""}
                </th>
                <td>{formatCount(bar.value)}</td>
                {target !== null ? <td>{formatCount(target)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** A bar's number inside its top: on the card's ink over a full bar, the page's ink over the
    lighter month in progress, and above a bar too short to hold it. None on bars too narrow
    for two digits (a phone), where the tooltip and the hidden table still give it. */
function InsideValue({
  x,
  y,
  width,
  height,
  value,
  partial,
}: {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  height?: number | string;
  value?: React.ReactNode;
  partial?: boolean;
}) {
  const [left, top, w, h] = [x, y, width, height].map(Number);
  const inside = h >= 24;
  if (w < 20) return null;
  return (
    <text
      x={left + w / 2}
      y={inside ? top + 16 : top - 6}
      textAnchor="middle"
      className={cn("text-caption font-semibold tabular-nums", inside && !partial ? "fill-primary-foreground" : "fill-foreground")}
    >
      {value}
    </text>
  );
}

/** The line named at its right end, with its value: "Target 55". */
function TargetName({ viewBox, name, value }: { viewBox?: unknown; name: string; value: number }) {
  const box = viewBox as { x?: number; y?: number; width?: number } | undefined;
  if (box?.x === undefined || box.y === undefined || box.width === undefined) return null;
  const x = box.x + box.width + 8;
  return (
    <text x={x} y={box.y} className="text-caption tabular-nums">
      <tspan x={x} dy="-0.2em" className="fill-muted-foreground">
        {name}
      </tspan>
      <tspan x={x} dy="1.2em" className="fill-foreground font-semibold">
        {formatCount(value)}
      </tspan>
    </text>
  );
}
