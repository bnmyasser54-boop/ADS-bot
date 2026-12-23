import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: LucideIcon }[];
  /** `element` is the segment that was pressed. */
  onChange: (value: T, element: Element) => void;
  size?: "default" | "sm";
  className?: string;
}

/** Pick one of a few. The highlight slides to the new choice. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "default",
  className,
}: SegmentedProps<T>) {
  const highlight = useId();

  return (
    <ToggleGroup
      type="single"
      value={value}
      spacing={1}
      aria-label={label}
      className={cn(
        "max-w-full overflow-x-auto rounded-lg border bg-secondary",
        size === "sm" ? "p-0.5" : "p-1",
        className,
      )}
    >
      {options.map(({ value: option, label: text, icon: Icon }) => (
        <ToggleGroupItem
          key={option}
          value={option}
          onClick={(event) => onChange(option, event.currentTarget)}
          className={cn(
            "relative grow cursor-pointer rounded-md text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=on]:bg-transparent data-[state=on]:text-foreground",
            size === "sm" ? "h-7 px-2.5 text-[13px]" : "h-8 px-3.5",
          )}
        >
          {option === value && (
            <motion.span
              layoutId={highlight}
              className="absolute inset-0 rounded-md border bg-accent"
              transition={{ type: "spring", stiffness: 480, damping: 38 }}
            />
          )}
          <span className="relative flex items-center gap-2">
            {Icon && <Icon />}
            {text}
          </span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
