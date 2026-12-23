import { cn } from "@/lib/utils";

export type DotTone = "live" | "idle" | "waiting" | "off";

const TONES: Record<DotTone, string> = {
  live: "bg-primary ring-3 ring-primary/20",
  idle: "bg-muted-foreground",
  waiting: "bg-sand",
  off: "bg-destructive-text",
};

/** Decorative. Always sits next to text that says the same thing. */
export function StatusDot({ tone, className }: { tone: DotTone; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("relative flex size-2 shrink-0", className)}>
      {/* Only the short-lived state pulses. An endless one would redraw the window all day. */}
      {tone === "waiting" && (
        <span className="absolute inset-0 rounded-full bg-sand opacity-60 motion-safe:animate-ping" />
      )}
      <span className={cn("relative size-full rounded-full transition-colors", TONES[tone])} />
    </span>
  );
}
