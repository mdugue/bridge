"use client";

/**
 * The scene's settings panel: beside the scene on a desktop, where it
 * slides off the canvas when closed, and a drawer from the same edge on
 * a phone, which a swipe puts away. One open state for each, since a
 * phone's starts closed whatever the desktop's is.
 */
import { cn } from "cn";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ComponentProps, CSSProperties } from "react";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useIsMobile } from "@/components/ui/use-media-query";

const SIDEBAR_WIDTH = "16rem";
const SIDEBAR_WIDTH_MOBILE = "18rem";
const SIDEBAR_KEYBOARD_SHORTCUT = "b";

/** A section's label in the panel: small, spaced capitals, quiet. */
const SECTION_LABEL =
  "font-semibold text-[11px] uppercase leading-none tracking-widest text-muted-foreground";

interface SidebarContextProps {
  isMobile: boolean;
  open: boolean;
  openMobile: boolean;
  setOpen: (open: boolean) => void;
  setOpenMobile: (open: boolean) => void;
  toggleSidebar: () => void;
}

const SidebarContext = createContext<SidebarContextProps | null>(null);

function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar must be used within a SidebarProvider.");
  }
  return context;
}

/** Holds the open state (no cookie: the site sets none, ADR 0043) and
 *  toggles it on Ctrl/⌘ B. */
function SidebarProvider({
  defaultOpen = true,
  className,
  style,
  ...props
}: ComponentProps<"div"> & { defaultOpen?: boolean }) {
  const isMobile = useIsMobile();
  const [openMobile, setOpenMobile] = useState(false);
  const [open, setOpen] = useState(defaultOpen);

  const toggleSidebar = useCallback(() => {
    if (isMobile) {
      setOpenMobile((was) => !was);
    } else {
      setOpen((was) => !was);
    }
  }, [isMobile]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === SIDEBAR_KEYBOARD_SHORTCUT &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  const context = useMemo<SidebarContextProps>(
    () => ({
      isMobile,
      open,
      openMobile,
      setOpen,
      setOpenMobile,
      toggleSidebar,
    }),
    [isMobile, open, openMobile, toggleSidebar]
  );

  return (
    <SidebarContext.Provider value={context}>
      <div
        className={cn("flex min-h-svh w-full", className)}
        style={{ "--sidebar-width": SIDEBAR_WIDTH, ...style } as CSSProperties}
        {...props}
      />
    </SidebarContext.Provider>
  );
}

/** The panel at the right edge. A phone's drawer needs a name for
 *  assistive technology: `title` and `description`, shown to no one. */
function Sidebar({
  title,
  description,
  className,
  children,
  ...props
}: ComponentProps<"div"> & { description: string; title: string }) {
  const { isMobile, open, openMobile, setOpenMobile } = useSidebar();

  if (isMobile) {
    return (
      <Drawer onOpenChange={setOpenMobile} open={openMobile} side="right">
        <DrawerContent
          className="w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground"
          style={{ "--sidebar-width": SIDEBAR_WIDTH_MOBILE } as CSSProperties}
          {...props}
        >
          <DrawerTitle className="sr-only">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">
            {description}
          </DrawerDescription>
          <div className="flex size-full min-h-0 flex-col">{children}</div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <div
      className="group hidden text-sidebar-foreground md:block"
      data-state={open ? "expanded" : "collapsed"}
    >
      {/* the room the panel takes beside the scene */}
      <div className="relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear group-data-[state=collapsed]:w-0" />
      <div
        className={cn(
          "fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) right-0 p-3 transition-[right] duration-200 ease-linear group-data-[state=collapsed]:right-[calc(var(--sidebar-width)*-1)] md:flex",
          className
        )}
        {...props}
      >
        <div className="flex size-full flex-col rounded-xl bg-sidebar shadow-xl ring-1 ring-sidebar-border">
          {children}
        </div>
      </div>
    </div>
  );
}

function SidebarHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("flex flex-col gap-2 p-2", className)} {...props} />
  );
}

function SidebarFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div className={cn("flex flex-col gap-2 p-2", className)} {...props} />
  );
}

function SidebarContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "no-scrollbar flex min-h-0 flex-1 flex-col gap-0 overflow-auto",
        className
      )}
      {...props}
    />
  );
}

export {
  SECTION_LABEL,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarProvider,
  useSidebar,
};
