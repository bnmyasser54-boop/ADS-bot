import type { Position } from "@/lib/bridge/types";
import { distanceBetween } from "@/lib/format";

/** Milliseconds between redraws while someone walks. They move a pixel or so in that time. */
const MOVE_INTERVAL = 40;

/** Further than this between two updates is a teleport. */
export const TELEPORT = 60;

/** Frame-rate independent easing toward a target. */
export const ease = (from: number, to: number, rate: number, seconds: number) =>
  to + (from - to) * Math.exp(-rate * seconds);

/**
 * How long to wait before asking for the next redraw. There are at least as many
 * as there are new positions, and the frame that is asked for adds its own wait.
 */
export const nextMove = (rate: number) => Math.min(MOVE_INTERVAL, 1_000 / rate) - 10;

interface Mark extends Position {
  target: Position;
}

/**
 * Moves the marks of an SVG map to where the game last said they are. One loop
 * does it for all of them, because a CSS transition for each makes the browser
 * redraw the map far more often than anyone can see.
 */
export class Glider {
  /** How many times a second there are new positions. */
  rate = 1;
  /** Puts everyone where they belong right away. */
  still = false;

  private readonly marks = new Map<SVGElement, Mark>();
  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;

  send(element: SVGElement, target: Position) {
    const mark = this.marks.get(element);
    if (!mark || this.still || distanceBetween(mark, target) > TELEPORT) {
      this.marks.set(element, { ...target, target });
      place(element, target);
      return;
    }
    mark.target = target;
    if (this.raf || this.timer !== undefined) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.step);
  }

  forget(element: SVGElement) {
    this.marks.delete(element);
  }

  private step = (now: number) => {
    this.raf = 0;
    const seconds = Math.min(Math.max(0, now - this.last) / 1_000, 0.25);
    this.last = now;

    // About one update behind, so everyone keeps moving until the next one.
    const pace = Math.max(4, this.rate);
    let moving = false;
    for (const [element, mark] of this.marks) {
      const { target } = mark;
      if (mark.x === target.x && mark.y === target.y) continue;
      const near = distanceBetween(mark, target) < 0.03;
      mark.x = near ? target.x : ease(mark.x, target.x, pace, seconds);
      mark.y = near ? target.y : ease(mark.y, target.y, pace, seconds);
      place(element, mark);
      moving = true;
    }
    if (!moving) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.raf = requestAnimationFrame(this.step);
    }, nextMove(this.rate));
  };
}

/** North is up, and SVG counts down the page. */
const place = (element: SVGElement, { x, y }: Position) =>
  element.setAttribute("transform", `translate(${x.toFixed(3)} ${(-y).toFixed(3)})`);
