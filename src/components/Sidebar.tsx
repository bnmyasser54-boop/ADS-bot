import { Fragment, useState } from "react";
import { Menu } from "lucide-react";
import { motion } from "motion/react";

import { OasisLogo } from "@/components/OasisLogo";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BOT_MENUS, findPage, HUB_PAGES, PAGE_GROUPS, SETTINGS_PAGE, type Page, type View } from "@/lib/pages";
import { cn } from "@/lib/utils";

const SLIDE = { type: "spring", stiffness: 480, damping: 38 } as const;

/** Every page. Folds to icons in medium windows and hands over to BottomNav in narrow ones. */
export function Sidebar({ view }: { view: View }) {
  return (
    <aside className="glass dunes:veiled flex w-14 shrink-0 flex-col rounded-xl max-md:hidden lg:w-52">
      <div className="flex h-14 shrink-0 items-center gap-2.5 max-lg:justify-center lg:px-3.5">
        <OasisLogo className="size-8 shrink-0" />
        <span className="type-display text-base font-semibold whitespace-nowrap max-lg:sr-only">
          OasisBot <span className="font-normal text-muted-foreground">Hub</span>
        </span>
      </div>
      <nav
        aria-label="Main"
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto px-2 pb-2"
      >
        {PAGE_GROUPS.map((pages, index) => (
          <Fragment key={pages[0].view}>
            {index > 0 && <Separator className="my-1.5 shrink-0" />}
            {pages.map((page) => (
              <SidebarLink key={page.view} {...page} active={page.view === view} />
            ))}
          </Fragment>
        ))}
      </nav>
    </aside>
  );
}

function SidebarLink({ view, label, icon: Icon, active }: Page & { active: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a
          href={`#${view}`}
          aria-current={active ? "page" : undefined}
          className={cn(
            // Shorter windows get tighter rows, so all fifteen fit without scrolling.
            "relative flex h-[clamp(1.8rem,4.5vh,2.25rem)] shrink-0 items-center gap-3 rounded-md font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset max-lg:justify-center lg:px-2.5",
            active ? "text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {active && (
            <motion.span
              layoutId="sidebar-active"
              className="absolute inset-0 rounded-[inherit] bg-accent shadow-[inset_0_1px_0_var(--glass-edge)]"
              transition={SLIDE}
            />
          )}
          <Icon
            aria-hidden="true"
            className={cn("relative size-4 shrink-0 max-lg:size-[18px]", active && "text-primary")}
          />
          <span className="relative truncate max-lg:sr-only">{label}</span>
        </a>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="lg:hidden">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

const SHORTCUTS = [...HUB_PAGES, BOT_MENUS.find((page) => page.view === "log")!];

/** Three shortcuts and a sheet with everything else. */
export function BottomNav({ view }: { view: View }) {
  const [open, setOpen] = useState(false);
  const elsewhere = !SHORTCUTS.some((page) => page.view === view);
  // Inside another menu, the last tab says which one.
  const current = elsewhere ? findPage(view) : null;
  const MenuIcon = current?.icon ?? Menu;

  const tab = (active: boolean) =>
    cn(
      "relative flex cursor-pointer flex-col items-center gap-1 rounded-lg py-2 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
      active ? "text-foreground" : "text-muted-foreground",
    );
  const highlight = (
    <motion.span
      layoutId="bottom-active"
      className="absolute inset-0 rounded-[inherit] bg-accent"
      transition={SLIDE}
    />
  );

  return (
    <nav
      aria-label="Main"
      className="glass frosted absolute inset-x-3 bottom-3 z-30 grid grid-cols-4 rounded-xl bg-popover/80 p-1 md:hidden"
    >
      {SHORTCUTS.map(({ view: target, label, icon: Icon }) => (
        <a
          key={target}
          href={`#${target}`}
          aria-current={target === view ? "page" : undefined}
          className={tab(target === view)}
        >
          {target === view && highlight}
          <Icon aria-hidden="true" className="relative size-[18px]" />
          <span className="relative">{label}</span>
        </a>
      ))}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className={tab(elsewhere)}>
          {elsewhere && highlight}
          <MenuIcon aria-hidden="true" className="relative size-[18px]" />
          <span className="relative max-w-full truncate px-1">{current?.label ?? "Menu"}</span>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="gap-0 rounded-t-xl bg-popover pb-4"
        >
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>
          <div className="grid grid-cols-3 gap-2 px-4">
            {[...BOT_MENUS, SETTINGS_PAGE].map(({ view: target, label, icon: Icon }) => (
              <a
                key={target}
                href={`#${target}`}
                aria-current={target === view ? "page" : undefined}
                onClick={() => setOpen(false)}
                className="flex flex-col items-center gap-1.5 rounded-lg border bg-secondary py-3 text-[13px] font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-[current]:border-primary/45 aria-[current]:bg-primary/14"
              >
                <Icon aria-hidden="true" className="size-[18px]" />
                {label}
              </a>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
