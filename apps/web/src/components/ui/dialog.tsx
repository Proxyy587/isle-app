"use client";
import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";

export const Dialog = D.Root;
export const DialogClose = D.Close;
export const DialogTitle = D.Title;
export const DialogDescription = D.Description;

/** shadcn-style DialogContent: portal, overlay and the site's .dlg surface. */
export const DialogContent = React.forwardRef<React.ElementRef<typeof D.Content>, React.ComponentPropsWithoutRef<typeof D.Content>>(
  ({ className, children, ...p }, ref) => (
    <D.Portal>
      <D.Overlay className="dlg-overlay" />
      <D.Content ref={ref} className={cn("dlg dlg-radix", className)} {...p}>{children}</D.Content>
    </D.Portal>
  ),
);
DialogContent.displayName = "DialogContent";
