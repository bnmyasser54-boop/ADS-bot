import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent text-sm font-medium whitespace-nowrap outline-none transition-[color,background-color,border-color,box-shadow,filter,opacity] duration-200",
    "focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
    // Commands stay focusable when they're off, like an unlit key.
    "aria-disabled:cursor-not-allowed aria-disabled:border-border aria-disabled:bg-transparent aria-disabled:bg-none aria-disabled:text-muted-foreground/80 aria-disabled:shadow-none aria-disabled:brightness-100",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.28),0_10px_24px_-14px_var(--primary)] hover:brightness-108",
        destructive:
          "bg-destructive text-white shadow-[inset_0_1px_0_oklch(1_0_0/0.2),0_10px_24px_-14px_var(--destructive)] hover:brightness-110",
        combo:
          "bg-linear-to-r bg-origin-border from-combo-from to-combo-to text-combo-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.35)] hover:brightness-106",
        outline: "border-input bg-transparent hover:bg-accent",
        secondary: "border-border bg-secondary text-secondary-foreground hover:bg-accent",
        ghost: "text-muted-foreground hover:bg-accent hover:text-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4",
        sm: "h-8 gap-1.5 px-3 text-[13px]",
        lg: "h-11 rounded-lg px-4",
        xl: "h-14 rounded-lg px-3 text-[15px] font-semibold [&_svg:not([class*='size-'])]:size-[18px]",
        tile: "h-auto min-h-16 flex-col justify-start gap-1.5 rounded-lg px-2 py-2.5 text-center text-[13px] leading-tight whitespace-normal",
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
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
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
