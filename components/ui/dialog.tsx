/** A focused task over the page: UI SDK's dialog, centred, with its ×. */
import {
  DialogBackdrop,
  DialogClose,
  DialogContent as DialogContentPart,
  DialogDescription as DialogDescriptionPart,
  DialogTitle as DialogTitlePart,
} from "@ui-sdk/react/dialog";
import { cn } from "cn";
import { XIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { backdropMotion, popupMotion } from "./motion";

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeLabel = "Schließen",
  ...props
}: Omit<ComponentProps<typeof DialogContentPart>, "children"> & {
  children?: ReactNode;
  /** the ×'s name, in the language of the dialog */
  closeLabel?: string;
  showCloseButton?: boolean;
}) {
  return (
    <>
      <DialogBackdrop
        className={cn(
          "fixed inset-0 bg-black/80 supports-backdrop-filter:backdrop-blur-xs",
          backdropMotion
        )}
      />
      <DialogContentPart
        className={cn(
          "fixed inset-0 m-auto grid h-fit max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] gap-4 overflow-y-auto rounded-xl bg-popover p-4 text-xs/relaxed text-popover-foreground ring-1 ring-foreground/10 outline-none sm:max-w-sm",
          popupMotion,
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogClose
            aria-label={closeLabel}
            render={
              <Button
                className="absolute top-2 right-2"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <XIcon aria-hidden="true" />
          </DialogClose>
        )}
      </DialogContentPart>
    </>
  );
}

function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1", className)} {...props} />;
}

function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    />
  );
}

function DialogTitle({
  className,
  ...props
}: ComponentProps<typeof DialogTitlePart>) {
  return (
    <DialogTitlePart
      className={cn("font-heading text-sm font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: ComponentProps<typeof DialogDescriptionPart>) {
  return (
    <DialogDescriptionPart
      className={cn(
        "text-xs/relaxed text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  );
}

export { Dialog, DialogTrigger } from "@ui-sdk/react/dialog";
export {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
};
