"use client"

import { glassContact } from "@/lib/glass-contact"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"
import { useGlassSurface } from "@/lib/use-glass-surface"

const buttonVariants = cva(
  "meniscus-button group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-[1.0625rem] leading-[1.125rem] font-medium whitespace-nowrap outline-none select-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[1.125rem]",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 dark:bg-destructive/20 dark:hover:bg-destructive/30",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-[50px] gap-1 px-5",
        xs: "h-7 gap-1 px-2.5 text-[.9375rem] [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-[34px] gap-1 px-3 text-[.9375rem] [&_svg:not([class*='size-'])]:size-4",
        lg: "h-[50px] gap-1 px-5 text-[1.0625rem]",
        icon: "size-[50px]",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-[34px] [&_svg:not([class*='size-'])]:size-4",
        "icon-lg": "size-[50px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ref,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"
  const surface = useGlassSurface(ref, .7)
  const glass = variant === "outline" || variant === "secondary"
  return (
    <Comp
      {...glassContact} data-slot="button"
      data-variant={variant}
      data-size={size}
      ref={glass ? surface : ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
