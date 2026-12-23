import type { LucideIcon } from "lucide-react";

import { useBot } from "@/hooks/use-bot";
import { usePicture } from "@/hooks/use-pictures";
import { cn } from "@/lib/utils";

interface GameIconProps {
  /** What the bot sent as `icon`. */
  icon: string | null | undefined;
  /** Stands in until the picture is here, and when the game has none. */
  fallback: LucideIcon;
  /** Edges it in sand, like everything else that's rare. */
  rare?: boolean;
  className?: string;
}

/** The game's own picture of a skill or an item, set into the hub's glass. */
export function GameIcon({ icon, fallback: Fallback, rare = false, className }: GameIconProps) {
  const { pictures } = useBot();
  const source = usePicture(pictures, icon ?? null);

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative grid size-7 shrink-0 place-items-center overflow-hidden rounded-[7px] bg-secondary text-muted-foreground",
        // Over the picture, so its square corners and hard frame disappear.
        "after:absolute after:inset-0 after:rounded-[inherit] after:border after:shadow-[inset_0_1px_0_0_var(--glass-edge)]",
        rare ? "after:border-sand/70" : "after:border-border",
        className,
      )}
    >
      {source ? (
        <img
          src={source}
          alt=""
          draggable={false}
          className="size-full animate-in object-cover duration-300 fade-in"
        />
      ) : (
        <Fallback className="size-[55%]" />
      )}
    </span>
  );
}
