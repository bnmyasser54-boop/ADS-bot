import { AnimatePresence, motion } from "motion/react";

import { StatusDot, type DotTone } from "@/components/StatusDot";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import type { ConnectionState, HubStatus } from "@/lib/bridge/types";
import { formatDuration } from "@/lib/format";

interface BotStatusProps {
  connection: ConnectionState;
  error?: string;
  status: HubStatus | null;
  onConnect: () => void;
}

interface Summary {
  headline: string;
  detail: string;
  tone: DotTone;
}

function summarize({ connection, error, status }: Omit<BotStatusProps, "onConnect">): Summary {
  if (connection === "connecting") {
    return { headline: "Connecting", detail: "Looking for the bridge", tone: "waiting" };
  }
  if (connection === "disconnected" || !status) {
    return {
      headline: "Disconnected",
      detail: error ?? "Commands are off until the bridge is back.",
      tone: "off",
    };
  }
  if (!status.character) {
    return {
      headline: "Not in game",
      detail: "Log a character in to use the training area.",
      tone: "idle",
    };
  }
  return {
    headline: status.running ? "Running" : "Stopped",
    detail: status.activity,
    tone: status.running ? "live" : "idle",
  };
}

/** The one thing to read from across the room. */
export function BotStatus({ onConnect, ...state }: BotStatusProps) {
  const { headline, detail, tone } = summarize(state);
  const startedAt = state.connection === "connected" ? (state.status?.startedAt ?? null) : null;
  const now = useNow(startedAt !== null);

  return (
    <div className="absolute top-0 left-0 max-w-[min(88%,30rem)] p-4 @xl:p-6">
      <p
        role="status"
        className="type-display relative overflow-hidden text-[clamp(1.9rem,6.5cqw,4.5rem)] leading-[1.16] font-semibold"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={headline}
            className="block whitespace-nowrap"
            initial={{ y: "75%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "-75%", opacity: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
          >
            {headline}
          </motion.span>
        </AnimatePresence>
      </p>

      <p className="mt-1 flex items-center gap-2.5 text-[15px]">
        <StatusDot tone={tone} />
        <span className="text-balance">{detail}</span>
      </p>

      {startedAt !== null && (
        <motion.p
          className="mt-3 text-xl font-medium tabular-nums @xl:text-2xl"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <span className="sr-only">Running for </span>
          {formatDuration(now - startedAt)}
        </motion.p>
      )}

      {state.connection === "disconnected" && (
        <Button className="mt-4" onClick={onConnect}>
          Reconnect
        </Button>
      )}
    </div>
  );
}
