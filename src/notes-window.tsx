import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "motion/react";
import {
  Bot,
  Coins,
  MessageCircle,
  Sparkles,
  Swords,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import type { Insight, InsightKind } from "@/lib/assistant";
import { resizeNotesWindow } from "@/lib/notes-window";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<InsightKind, LucideIcon> = {
  progress: Sparkles,
  performance: TrendingUp,
  loot: Coins,
  combat: Swords,
  warning: TriangleAlert,
  chat: MessageCircle,
  system: Bot,
};

const TONE_CLASS: Record<Insight["tone"], string> = {
  info: "text-muted-foreground",
  success: "text-primary",
  warning: "text-warning",
  danger: "text-destructive-text",
};

/** How long a note stays on screen. */
const NOTE_LIFE_MS = 9_000;

/**
 * The assistant's notes in their own always-on-top window: they stay visible
 * over the embedded game, where a toast inside the Hub would be covered.
 */
export function NotesWindow() {
  const [notes, setNotes] = useState<Insight[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stop: (() => void) | undefined;
    void listen<Insight>("assistant-note", (event) => {
      const note = event.payload;
      setNotes((current) => [note, ...current.filter((item) => item.id !== note.id)].slice(0, 3));
    })
      .then((unlisten) => {
        stop = unlisten;
      })
      .catch(() => undefined);
    return () => stop?.();
  }, []);

  // Notes fall away on their own.
  useEffect(() => {
    if (!notes.length) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNotes((current) => current.filter((note) => now - note.at < NOTE_LIFE_MS));
    }, 500);
    return () => window.clearInterval(timer);
  }, [notes.length]);

  // The window is exactly as big as the notes; it hides itself when there are none.
  useEffect(() => {
    const element = rootRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let frame: number | null = null;
    const push = () => {
      frame = null;
      const bounds = element.getBoundingClientRect();
      const height = Math.ceil(Math.max(bounds.height, element.scrollHeight));
      void resizeNotesWindow(420, height);
    };
    const observer = new ResizeObserver(() => {
      if (frame === null) frame = requestAnimationFrame(push);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={rootRef} className="flex w-[420px] flex-col gap-2 bg-transparent p-1">
      <AnimatePresence initial={false}>
        {notes.map((note) => {
          const Icon = KIND_ICON[note.kind];
          return (
            <motion.div
              key={note.id}
              layout
              initial={{ opacity: 0, x: 28, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 28, scale: 0.96, transition: { duration: 0.16 } }}
              transition={{ type: "spring", stiffness: 420, damping: 34 }}
            >
              <button
                type="button"
                onClick={() => setNotes((current) => current.filter((item) => item.id !== note.id))}
                className="flex w-full items-start gap-2.5 rounded-2xl border bg-popover/95 px-3.5 py-2.5 text-left text-popover-foreground shadow-[0_18px_50px_-20px_var(--glass-shadow)] backdrop-blur-md transition-colors hover:bg-accent"
              >
                <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", TONE_CLASS[note.tone])} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] leading-snug font-medium">{note.title}</span>
                  {note.detail && (
                    <span className="block text-xs leading-snug text-muted-foreground">
                      {note.detail}
                    </span>
                  )}
                </span>
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
