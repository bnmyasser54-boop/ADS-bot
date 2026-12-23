import type { ComponentProps } from "react";
import { LoaderCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { BotCommand } from "@/lib/bridge/types";
import { COMMANDS, type Availability } from "@/lib/commands";

const MotionButton = motion.create(Button);

interface CommandButtonProps
  extends Pick<ComponentProps<typeof Button>, "variant" | "size" | "className"> {
  command: BotCommand;
  availability: Availability;
  pending: boolean;
  onRun: (command: BotCommand) => void;
}

/** A button for one bot command. Hovering it while it's off explains why. */
export function CommandButton({
  command,
  availability,
  pending,
  onRun,
  ...style
}: CommandButtonProps) {
  const { label, pendingLabel, icons } = COMMANDS[command];
  const off = !availability.enabled && !pending;
  const idle = !off && !pending;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <MotionButton
          {...style}
          whileTap={idle ? { scale: 0.97 } : undefined}
          transition={{ type: "spring", stiffness: 700, damping: 32 }}
          aria-disabled={off || undefined}
          aria-busy={pending || undefined}
          onClick={() => {
            if (idle) onRun(command);
          }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={pending ? "busy" : "idle"}
              className="flex items-center gap-1"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={{ duration: 0.12 }}
            >
              {pending ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                icons.map((Icon, index) => <Icon key={index} />)
              )}
            </motion.span>
          </AnimatePresence>
          <span>{pending ? pendingLabel : label}</span>
        </MotionButton>
      </TooltipTrigger>
      {off && availability.reason && (
        <TooltipContent sideOffset={6} className="max-w-56">
          {availability.reason}
        </TooltipContent>
      )}
    </Tooltip>
  );
}
