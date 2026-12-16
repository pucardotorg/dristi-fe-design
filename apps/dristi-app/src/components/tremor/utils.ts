"use client";
/* eslint-disable -- vendored from Tremor Raw (Apache-2.0), see README.md. */

import * as React from "react";
import type { ClassValue } from "clsx";
import { cn } from "@/lib/utils";
import type { AxisDomain } from "recharts/types/util/types";

export type ColorUtility = "bg" | "stroke" | "fill" | "text"

/**
 * The chart palette, on the DS tokens: the five categorical series colours ("different
 * series" only, never status), then the status solids and a neutral for charts whose
 * colour carries a meaning, such as a stage past its limit.
 */
export const chartColors = {
  chart1: { bg: "bg-chart-1", stroke: "stroke-chart-1", fill: "fill-chart-1", text: "text-chart-1" },
  chart2: { bg: "bg-chart-2", stroke: "stroke-chart-2", fill: "fill-chart-2", text: "text-chart-2" },
  chart3: { bg: "bg-chart-3", stroke: "stroke-chart-3", fill: "fill-chart-3", text: "text-chart-3" },
  chart4: { bg: "bg-chart-4", stroke: "stroke-chart-4", fill: "fill-chart-4", text: "text-chart-4" },
  chart5: { bg: "bg-chart-5", stroke: "stroke-chart-5", fill: "fill-chart-5", text: "text-chart-5" },
  brandMuted: { bg: "bg-brand-muted", stroke: "stroke-brand-muted", fill: "fill-brand-muted", text: "text-brand-muted-foreground" },
  success: { bg: "bg-success", stroke: "stroke-success", fill: "fill-success", text: "text-success-ink" },
  warning: { bg: "bg-warning", stroke: "stroke-warning", fill: "fill-warning", text: "text-warning-ink" },
  destructive: { bg: "bg-destructive", stroke: "stroke-destructive", fill: "fill-destructive", text: "text-destructive-ink" },
  neutral: { bg: "bg-track", stroke: "stroke-track", fill: "fill-track", text: "text-muted-foreground" },
} as const satisfies {
  [color: string]: {
    [key in ColorUtility]: string
  }
}

export type AvailableChartColorsKeys = keyof typeof chartColors

export const AvailableChartColors: AvailableChartColorsKeys[] = Object.keys(
  chartColors,
) as Array<AvailableChartColorsKeys>

export const constructCategoryColors = (
  categories: string[],
  colors: AvailableChartColorsKeys[],
): Map<string, AvailableChartColorsKeys> => {
  const categoryColors = new Map<string, AvailableChartColorsKeys>()
  categories.forEach((category, index) => {
    categoryColors.set(category, colors[index % colors.length])
  })
  return categoryColors
}

export const getColorClassName = (
  color: AvailableChartColorsKeys,
  type: ColorUtility,
): string => {
  const fallbackColor = {
    bg: "bg-track",
    stroke: "stroke-track",
    fill: "fill-track",
    text: "text-muted-foreground",
  }
  return chartColors[color]?.[type] ?? fallbackColor[type]
}

// Tremor cx [v0.0.0]




/** The app's merge, which knows the DS text roles are sizes, not colours. */
export function cx(...args: ClassValue[]) {
  return cn(...args)
}

// Tremor focusRing [v0.0.1]

export const focusRing = [
  // base
  "outline outline-offset-2 outline-0 focus-visible:outline-2",
  // outline color
  "outline-ring",
]

// Tremor focusInput [v0.0.2]

export const focusInput = [
  // base
  "focus:ring-2",
  // ring color
  "focus:ring-blue-200",
  // border color
  "focus:border-primary",
]

// Tremor getYAxisDomain [v0.0.0]

export const getYAxisDomain = (
  autoMinValue: boolean,
  minValue: number | undefined,
  maxValue: number | undefined,
) => {
  const minDomain = autoMinValue ? "auto" : (minValue ?? 0)
  const maxDomain = maxValue ?? "auto"
  return [minDomain, maxDomain]
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// Tremor hasOnlyOneValueForKey [v0.1.0]

export function hasOnlyOneValueForKey(
  array: any[],
  keyToCheck: string,
): boolean {
  const val: any[] = []

  for (const obj of array) {
    if (Object.prototype.hasOwnProperty.call(obj, keyToCheck)) {
      val.push(obj[keyToCheck])
      if (val.length > 1) {
        return false
      }
    }
  }

  return true
}

// Tremor useOnWindowResize [v0.0.2]



export const useOnWindowResize = (handler: () => void) => {
  React.useEffect(() => {
    const handleResize = () => {
      handler()
    }
    handleResize()
    window.addEventListener("resize", handleResize)

    return () => window.removeEventListener("resize", handleResize)
  }, [handler])
}
