"use client";
/* eslint-disable -- vendored from Tremor Raw (Apache-2.0), see README.md; kept close to upstream. */

import { cx } from "./utils";
// Tremor Badge [v1.0.0]

import React from "react"
import { tv, type VariantProps } from "./tv"



const badgeVariants = tv({
  base: cx(
    "inline-flex items-center gap-x-1 whitespace-nowrap rounded-md px-2 py-1 text-caption font-medium ring-1 ring-inset",
  ),
  variants: {
    variant: {
      default: [
        "bg-brand-muted text-brand-muted-foreground ring-primary",
        "",
      ],
      neutral: [
        "bg-accent text-foreground ring-border",
        "",
      ],
      success: [
        "bg-success-muted text-success-muted-foreground ring-success",
        "",
      ],
      error: [
        "bg-destructive-muted text-destructive-muted-foreground ring-destructive",
        "",
      ],
      warning: [
        "bg-warning-muted text-warning-muted-foreground ring-warning",
        "",
      ],
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

interface BadgeProps
  extends React.ComponentPropsWithoutRef<"span">,
  VariantProps<typeof badgeVariants> { }

const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant, ...props }: BadgeProps, forwardedRef) => {
    return (
      <span
        ref={forwardedRef}
        className={cx(badgeVariants({ variant }), className)}
        tremor-id="tremor-raw"
        {...props}
      />
    )
  },
)

Badge.displayName = "Badge"

export { Badge, badgeVariants, type BadgeProps }
