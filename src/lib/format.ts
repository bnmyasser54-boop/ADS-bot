import type { Position } from "@/lib/bridge/types";

const clock = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export const formatClock = (time: number) => clock.format(time);

/** 767000 becomes "00:12:47". */
export function formatDuration(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const parts = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
  return parts.map((part) => String(part).padStart(2, "0")).join(":");
}

const number = new Intl.NumberFormat();
export const formatNumber = (value: number) => number.format(value);

/** plural(1, "skill") is "1 skill", plural(2, "skill") is "2 skills". */
export const plural = (count: number, one: string) =>
  `${formatNumber(count)} ${one}${count === 1 ? "" : "s"}`;

export const formatPosition = ({ x, y }: Position) => `${Math.round(x)}, ${Math.round(y)}`;

export const distanceBetween = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y);
