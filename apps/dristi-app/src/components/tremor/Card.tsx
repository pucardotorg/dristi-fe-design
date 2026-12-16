"use client";
/* eslint-disable -- vendored from Tremor Raw (Apache-2.0), see README.md; kept close to upstream. */

import { cx } from "./utils";
// Tremor Card [v1.0.0]

import React from "react"
import { Slot as SlotPrimitive } from "radix-ui"
const Slot = SlotPrimitive.Root



interface CardProps extends React.ComponentPropsWithoutRef<"div"> {
  asChild?: boolean
}

const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, asChild, ...props }, forwardedRef) => {
    const Component = asChild ? Slot : "div"
    return (
      <Component
        ref={forwardedRef}
        className={cx(
          // base
          "relative w-full rounded-lg border p-6 text-left shadow-xs",
          // background color
          "bg-card",
          // border color
          "border-border",
          className,
        )}
        tremor-id="tremor-raw"
        {...props}
      />
    )
  },
)

Card.displayName = "Card"

export { Card, type CardProps }
