"use client"

import * as React from "react"
import { Popover as PopoverPrimitive } from "@base-ui/react/popover"

import { cn } from "@/lib/utils"

const Popover = PopoverPrimitive.Root

// Base UI composes with `render={<element />}` where Radix used `asChild`.
const PopoverTrigger = PopoverPrimitive.Trigger

const PopoverClose = PopoverPrimitive.Close

const PopoverTitle = PopoverPrimitive.Title

const PopoverContent = React.forwardRef(({ className, side = "bottom", align = "center", sideOffset = 8, positionerClassName, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Positioner side={side} align={align} sideOffset={sideOffset} collisionPadding={12} className={cn("z-50 outline-none", positionerClassName)}>
      <PopoverPrimitive.Popup
        ref={ref}
        className={cn(
          "origin-[var(--transform-origin)] rounded-xl border border-slate-200/80 bg-popover p-4 text-popover-foreground shadow-[0_1px_2px_rgba(15,23,42,0.06),0_12px_32px_-8px_rgba(15,23,42,0.18)] outline-none transition-[opacity,transform] duration-150 ease-out data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0",
          className
        )}
        {...props} />
    </PopoverPrimitive.Positioner>
  </PopoverPrimitive.Portal>
))
PopoverContent.displayName = "PopoverContent"

export { Popover, PopoverTrigger, PopoverContent, PopoverClose, PopoverTitle }
