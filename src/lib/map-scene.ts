import type { Position, TrainingArea } from "@/lib/bridge/types";
import { distanceBetween } from "@/lib/format";

/**
 * Draws the training map: raked sand that parts around the training area, with
 * the character as a dot. The lines are the streamlines of a flow around a
 * circle, which is why they close up smoothly when the area moves.
 *
 * It only animates while something is changing, so an idle hub costs nothing.
 * There are two canvases. The ground (sand, water, shoreline) is expensive and
 * barely moves while the bot runs, so it redraws far less often than the actors
 * (the character and the ripples).
 */

export interface MapState {
  position: Position | null;
  area: TrainingArea | null;
  running: boolean;
  buffing: boolean;
  /** False jumps straight to each new state and never loops. */
  animated: boolean;
}

export interface MapPalette {
  line: string;
  shade: string;
  ring: string;
  waterCore: string;
  waterEdge: string;
  marker: string;
  markerEdge: string;
  aura: string;
}

interface Size {
  width: number;
  height: number;
  /** Height covered by the readout along the bottom edge. */
  inset: number;
}

const LINE_GAP = 11;
// Points along each line. The curves are gentle except right by the area.
const SAMPLE_STEP = 14;
const FINE_STEP = 5;
const FOCUS_X = 0.64;
const DEFAULT_RADIUS = 50;
const TRAIL_LENGTH = 44;
const EDGE_MARGIN = 20;
const TAU = Math.PI * 2;

// Milliseconds between redraws while only wind and walking are going on. Both
// move a pixel or so per step at these rates. Transitions get every frame.
const GROUND_INTERVAL = 150;
const ACTORS_INTERVAL = 40;

/** Frame-rate independent easing toward a target. */
const ease = (from: number, to: number, rate: number, seconds: number) =>
  to + (from - to) * Math.exp(-rate * seconds);

const smoothstep = (low: number, high: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

const wrap = (value: number, size: number) => ((value % size) + size) % size;

/**
 * How far a line of sand is pushed off straight at a point, in pixels. Low, slow
 * swells whose slope stays well under 1, so neighbouring lines never cross.
 */
export const dune = (x: number, y: number, time: number) =>
  5.4 * Math.sin(0.037 * x + 0.021 * y + 0.5 * time) +
  3 * Math.sin(0.071 * x - 0.045 * y + 1.7 + 0.38 * time) +
  3.4 * Math.sin(0.016 * x + 0.06 * y + 4.1);

export class MapScene {
  private size: Size = { width: 0, height: 0, inset: 0 };
  private state: MapState = {
    position: null,
    area: null,
    running: false,
    buffing: false,
    animated: true,
  };

  // What is on screen right now. Eases toward `state`.
  private camera: Position | null = null;
  private area: TrainingArea | null = null;
  private player: Position | null = null;
  private heading: number | null = null;
  private open = 0;
  private openSpeed = 0;
  private energy = 0;
  private aura = 0;
  private clock = 0;
  private wind = 0;
  private trail: Position[] = [];
  private pulse: number | null = null;

  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private groundDrawnAt = 0;
  private readonly ground: CanvasRenderingContext2D;
  private readonly actors: CanvasRenderingContext2D;

  constructor(
    ground: HTMLCanvasElement,
    actors: HTMLCanvasElement,
    private readonly label: HTMLElement,
    private palette: MapPalette,
  ) {
    this.ground = ground.getContext("2d")!;
    this.actors = actors.getContext("2d")!;
  }

  update(state: MapState) {
    const previous = this.state;
    this.state = state;
    if (state.animated) {
      this.wake();
      return;
    }

    this.rest();
    this.jump();
    // Between updates usually only the character has moved.
    const sameGround =
      !previous.animated &&
      previous.running === state.running &&
      state.area !== null &&
      previous.area?.x === state.area.x &&
      previous.area.y === state.area.y &&
      previous.area.radius === state.area.radius;
    if (sameGround) this.drawActors();
    else this.draw();
  }

  resize(size: Size) {
    this.size = size;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    fitCanvas(this.ground, size.width, size.height, ratio);
    // The actors stop where the readout starts, so its blur isn't redone for them.
    const reach = Math.max(0, size.height - size.inset + 12);
    fitCanvas(this.actors, size.width, reach, ratio);
    this.actors.canvas.style.width = `${size.width}px`;
    this.actors.canvas.style.height = `${reach}px`;
    this.draw();
    if (this.state.animated) this.wake();
  }

  setPalette(palette: MapPalette) {
    this.palette = palette;
    this.draw();
  }

  destroy() {
    this.rest();
  }

  /* ---------------------------------------------------------------- motion */

  /** Starts the loop, or cuts a slow wait short so new input shows right away. */
  private wake() {
    // The first state can arrive before the first size does. resize() picks it up.
    if (this.raf || !this.size.width) return;
    if (this.timer === undefined) this.last = performance.now();
    this.requestFrame();
  }

  private rest() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.raf = 0;
    this.timer = undefined;
  }

  private requestFrame = () => {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.raf = requestAnimationFrame(this.frame);
  };

  private frame = (now: number) => {
    this.raf = 0;
    const seconds = Math.min(Math.max(0, now - this.last) / 1000, 0.08);
    this.last = now;

    const pace = this.step(seconds);
    if (pace !== "slow" || now - this.groundDrawnAt >= GROUND_INTERVAL) {
      this.drawGround();
      this.groundDrawnAt = now;
    }
    this.drawActors();

    if (pace === "fast") this.requestFrame();
    // Wait a little less than the interval, since the next frame adds its own.
    else if (pace === "slow") this.timer = setTimeout(this.requestFrame, ACTORS_INTERVAL - 10);
  };

  /** Moves everything a little closer to `state` and says how busy that was. */
  private step(seconds: number): "still" | "slow" | "fast" {
    const { position, area, running, buffing } = this.state;
    let fast = false;
    let slow = false;

    // The sand closes over the old area before a new one opens.
    if (!this.area && area) this.area = { ...area };
    const relocating = !area || !this.area || distanceBetween(area, this.area) > 0.5;
    if (!relocating) {
      this.openSpeed += ((1 - this.open) * 64 - this.openSpeed * 10.5) * seconds;
      this.open = Math.max(0, this.open + this.openSpeed * seconds);
      if (Math.abs(1 - this.open) > 0.002 || Math.abs(this.openSpeed) > 0.01) fast = true;
      else this.open = 1;
    } else if (this.area) {
      this.openSpeed = 0;
      this.open = ease(this.open, 0, 13, seconds);
      if (this.open < 0.03) {
        this.open = 0;
        this.area = area ? { ...area } : null;
        if (area) this.pulse = 0;
      }
      fast = true;
    }
    if (this.area && area && Math.abs(this.area.radius - area.radius) > 0.05) {
      this.area.radius = ease(this.area.radius, area.radius, 6, seconds);
      fast = true;
    }

    const anchor = this.area ?? position;
    if (anchor) {
      this.camera ??= { x: anchor.x, y: anchor.y };
      if (distanceBetween(this.camera, anchor) > 0.04) {
        this.camera.x = ease(this.camera.x, anchor.x, 4, seconds);
        this.camera.y = ease(this.camera.y, anchor.y, 4, seconds);
        fast = true;
      }
    }

    if (this.followPlayer(position, seconds)) slow = true;

    if (this.pulse !== null) {
      this.pulse += seconds / 1.1;
      if (this.pulse >= 1) this.pulse = null;
      fast = true;
    }

    this.energy = ease(this.energy, running ? 1 : 0, 2.6, seconds);
    if (!running && this.energy < 0.005) this.energy = 0;
    this.aura = ease(this.aura, buffing ? 1 : 0, 6, seconds);
    if (!buffing && this.aura < 0.01) this.aura = 0;
    if (this.aura > 0) fast = true;
    if (this.energy > 0) slow = true;

    this.clock += seconds;
    this.wind += seconds * this.energy;

    return fast ? "fast" : slow ? "slow" : "still";
  }

  private followPlayer(position: Position | null, seconds: number) {
    if (!position) {
      this.player = null;
      this.heading = null;
      this.trail = [];
      return false;
    }
    if (!this.player || distanceBetween(this.player, position) > 60) {
      // First sighting, or a teleport.
      this.player = { x: position.x, y: position.y };
      this.trail = [];
      return false;
    }

    const gap = distanceBetween(this.player, position);
    if (gap < 0.03) return false;

    const target = Math.atan2(position.y - this.player.y, position.x - this.player.x);
    if (this.heading === null) this.heading = target;
    const turn = wrap(target - this.heading + Math.PI, TAU) - Math.PI;
    if (gap > 0.25) this.heading += turn * (1 - Math.exp(-9 * seconds));

    this.player.x = ease(this.player.x, position.x, 6.5, seconds);
    this.player.y = ease(this.player.y, position.y, 6.5, seconds);

    const tail = this.trail[this.trail.length - 1];
    if (!tail || distanceBetween(tail, this.player) > 0.9) {
      this.trail.push({ ...this.player });
      if (this.trail.length > TRAIL_LENGTH) this.trail.shift();
    }
    return true;
  }

  private jump() {
    const { position, area, running, buffing } = this.state;
    const anchor = area ?? position;
    this.area = area ? { ...area } : null;
    this.camera = anchor ? { x: anchor.x, y: anchor.y } : null;
    this.player = position ? { ...position } : null;
    this.heading = null;
    this.trail = [];
    this.pulse = null;
    this.open = area ? 1 : 0;
    this.openSpeed = 0;
    this.energy = running ? 1 : 0;
    this.aura = buffing ? 1 : 0;
  }

  /* --------------------------------------------------------------- drawing */

  /** Pixel radius of the area. It keeps its size on screen; the scale adapts. */
  private get ringSize() {
    return Math.min((this.size.height - this.size.inset) * 0.37, this.size.width * 0.22);
  }

  private get scale() {
    return this.ringSize / (this.area?.radius ?? DEFAULT_RADIUS);
  }

  private get focus(): Position {
    return { x: this.size.width * FOCUS_X, y: (this.size.height - this.size.inset) * 0.5 };
  }

  /** World to pixels. North is up, so Y flips. */
  private project({ x, y }: Position): Position {
    const camera = this.camera ?? { x: 0, y: 0 };
    return {
      x: this.focus.x + (x - camera.x) * this.scale,
      y: this.focus.y - (y - camera.y) * this.scale,
    };
  }

  /** Where the area sits, or would sit, in pixels. */
  private get ring(): Position {
    return this.area ? this.project(this.area) : this.focus;
  }

  private draw() {
    if (!this.size.width) return;
    this.drawGround();
    this.drawActors();
  }

  private drawGround() {
    const { ground: context, ring } = this;
    context.clearRect(0, 0, this.size.width, this.size.height);
    this.drawSand(context, ring);
    if (this.area) this.drawArea(context, ring);
    if (this.pulse !== null) this.drawPulse(context, ring, this.pulse);
  }

  private drawActors() {
    const { actors: context, ring } = this;
    context.clearRect(0, 0, this.size.width, this.size.height);
    if (this.area && this.energy > 0) this.drawRipples(context, ring);
    this.drawPlayer(context, ring);
  }

  private drawSand(context: CanvasRenderingContext2D, ring: Position) {
    const { scale, focus } = this;
    const { width, height } = this.size;
    const camera = this.camera ?? { x: 0, y: 0 };
    const stone = this.area ? (this.ringSize + 7) * this.open : 0;
    const drift = wrap(focus.y + camera.y * scale, LINE_GAP);

    const lines = new Path2D();
    for (let flat = drift - LINE_GAP * 2; flat < height + LINE_GAP * 2; flat += LINE_GAP) {
      const side = flat < ring.y ? -1 : 1;
      const away = Math.max(Math.abs(flat - ring.y), 0.5);
      const worldY = camera.y - (flat - focus.y) / scale;

      let x = -SAMPLE_STEP;
      while (x <= width + SAMPLE_STEP) {
        const across = x - ring.x;
        const bent = stone > 1 ? bendAround(across, away, stone) : away;
        const calm = stone > 1 ? smoothstep(stone, stone * 2.3, Math.hypot(across, bent)) : 1;
        const worldX = camera.x + (x - focus.x) / scale;
        const y = ring.y + side * bent + dune(worldX, worldY, this.wind) * calm;
        if (x < 0) lines.moveTo(x, y);
        else lines.lineTo(x, y);
        x += away < stone && Math.abs(across) < stone * 1.5 ? FINE_STEP : SAMPLE_STEP;
      }
    }

    // A dark groove with a lit edge reads as raked rather than drawn.
    context.lineWidth = 1.1;
    context.lineJoin = "bevel";
    context.save();
    context.translate(0, 1.4);
    context.strokeStyle = this.palette.shade;
    context.stroke(lines);
    context.restore();
    context.strokeStyle = this.palette.line;
    context.stroke(lines);

    this.softenSand(context);
  }

  /** Rubs the lines out behind the status text and in a few shaded hollows. */
  private softenSand(context: CanvasRenderingContext2D) {
    const { width, height } = this.size;
    const camera = this.camera ?? { x: 0, y: 0 };

    context.save();
    context.globalCompositeOperation = "destination-out";

    const reach = Math.min(width * 0.56, 520);
    const text = context.createRadialGradient(0, 0, 0, 0, 0, reach);
    text.addColorStop(0, "rgba(0,0,0,0.92)");
    text.addColorStop(0.5, "rgba(0,0,0,0.6)");
    text.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = text;
    context.fillRect(0, 0, reach, Math.min(reach, height));

    const hollow = Math.max(width, height) * 0.34;
    for (let i = 0; i < 3; i++) {
      const x = wrap(width * (0.18 + i * 0.41) - camera.x * this.scale * 0.6, width * 1.3) - width * 0.15;
      const y = height * (0.82 - i * 0.3);
      const shade = context.createRadialGradient(x, y, 0, x, y, hollow);
      shade.addColorStop(0, "rgba(0,0,0,0.55)");
      shade.addColorStop(1, "rgba(0,0,0,0)");
      context.fillStyle = shade;
      context.fillRect(x - hollow, y - hollow, hollow * 2, hollow * 2);
    }
    context.restore();
  }

  private drawArea(context: CanvasRenderingContext2D, ring: Position) {
    const { palette, energy } = this;
    const radius = this.ringSize * this.open;
    if (radius < 1) return;

    const water = context.createRadialGradient(
      ring.x,
      ring.y - radius * 0.25,
      0,
      ring.x,
      ring.y,
      radius,
    );
    water.addColorStop(0, palette.waterCore);
    water.addColorStop(1, palette.waterEdge);
    context.globalAlpha = 0.62 + energy * 0.38;
    context.fillStyle = water;
    circle(context, ring, radius);
    context.fill();

    // Shoreline, with a glow that grows when the bot starts.
    context.strokeStyle = palette.ring;
    context.lineWidth = 9;
    context.globalAlpha = 0.05 + energy * 0.11;
    circle(context, ring, radius);
    context.stroke();
    context.lineWidth = 1.75;
    context.globalAlpha = 0.72 + energy * 0.28;
    circle(context, ring, radius);
    context.stroke();

    // Centre mark.
    context.lineWidth = 1.25;
    context.globalAlpha = 0.7;
    context.beginPath();
    context.moveTo(ring.x - 5, ring.y);
    context.lineTo(ring.x + 5, ring.y);
    context.moveTo(ring.x, ring.y - 5);
    context.lineTo(ring.x, ring.y + 5);
    context.stroke();

    context.globalAlpha = 1;
  }

  /** One wave outward when the area lands somewhere new. */
  private drawPulse(context: CanvasRenderingContext2D, ring: Position, age: number) {
    const progress = 1 - (1 - age) ** 3;
    context.strokeStyle = this.palette.ring;
    context.lineWidth = 2.5 * (1 - age);
    context.globalAlpha = (1 - age) * 0.8;
    circle(context, ring, this.ringSize * (0.2 + progress * 1.9));
    context.stroke();
    context.globalAlpha = 1;
  }

  /** Rings spreading over the water while the bot runs. */
  private drawRipples(context: CanvasRenderingContext2D, ring: Position) {
    context.strokeStyle = this.palette.ring;
    context.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const progress = this.state.animated ? wrap(this.wind * 0.2 + i / 3, 1) : (i + 1) / 4;
      context.globalAlpha = Math.sin(progress * Math.PI) * 0.34 * this.energy;
      circle(context, ring, this.ringSize * this.open * progress);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  private drawPlayer(context: CanvasRenderingContext2D, ring: Position) {
    if (!this.player) {
      this.label.style.opacity = "0";
      return;
    }
    const { palette } = this;
    const { width, height, inset } = this.size;
    const actual = this.project(this.player);
    // Far from the area, the dot waits at the edge that points toward it.
    const spot = {
      x: Math.min(width - EDGE_MARGIN, Math.max(EDGE_MARGIN, actual.x)),
      y: Math.min(height - inset - EDGE_MARGIN, Math.max(EDGE_MARGIN, actual.y)),
    };
    const offMap = Math.hypot(actual.x - spot.x, actual.y - spot.y) > 1;

    // A dashed line back to the area when the character is outside it.
    const away = Math.hypot(spot.x - ring.x, spot.y - ring.y);
    const shore = this.ringSize * this.open + 5;
    if (this.area && away - 14 > shore + 8) {
      const unit = { x: (spot.x - ring.x) / away, y: (spot.y - ring.y) / away };
      context.save();
      context.setLineDash([3, 5]);
      context.lineWidth = 1.5;
      context.strokeStyle = palette.marker;
      context.globalAlpha = 0.6;
      context.beginPath();
      context.moveTo(ring.x + unit.x * shore, ring.y + unit.y * shore);
      context.lineTo(ring.x + unit.x * (away - 14), ring.y + unit.y * (away - 14));
      context.stroke();
      context.restore();
    }

    // Butt caps, or the overlapping ends show up as beads.
    context.strokeStyle = palette.marker;
    context.lineCap = "butt";
    context.lineWidth = 2;
    for (let i = 1; i < this.trail.length; i++) {
      const from = this.project(this.trail[i - 1]);
      const to = this.project(this.trail[i]);
      context.globalAlpha = (i / this.trail.length) ** 2 * 0.55;
      context.beginPath();
      context.moveTo(from.x, from.y);
      context.lineTo(to.x, to.y);
      context.stroke();
    }

    if (this.aura > 0) {
      context.strokeStyle = palette.aura;
      context.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        const progress = wrap(this.clock * 0.95 + i / 2, 1);
        context.globalAlpha = Math.sin(progress * Math.PI) * this.aura;
        circle(context, spot, 32 - progress * 22);
        context.stroke();
      }
    }

    context.fillStyle = palette.marker;
    context.globalAlpha = 0.18;
    circle(context, spot, 11);
    context.fill();
    context.globalAlpha = 1;

    const bearing = offMap ? Math.atan2(spot.y - actual.y, actual.x - spot.x) : this.heading;
    if (bearing !== null) {
      context.save();
      context.translate(spot.x, spot.y);
      context.rotate(-bearing);
      context.beginPath();
      context.moveTo(14.5, 0);
      context.lineTo(8.5, -4);
      context.lineTo(8.5, 4);
      context.closePath();
      context.fill();
      context.restore();
    }

    circle(context, spot, 5.5);
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = palette.markerEdge;
    context.stroke();

    const half = this.label.offsetWidth / 2;
    const labelX = Math.min(width - half - 8, Math.max(half + 8, spot.x));
    // Keep the name off the shoreline: outside the area it goes on the far side.
    const below = away > shore && spot.y > ring.y && spot.y + 34 < height - inset;
    const room = this.aura * 18;
    const labelY = below ? spot.y + 15 + room : spot.y - 36 - room;
    this.label.style.opacity = "1";
    this.label.style.transform = `translate(${labelX - half}px, ${labelY}px)`;
  }
}

function fitCanvas(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  ratio: number,
) {
  const { canvas } = context;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function circle(context: CanvasRenderingContext2D, center: Position, radius: number) {
  context.beginPath();
  context.arc(center.x, center.y, Math.max(0, radius), 0, TAU);
}

/**
 * How far from the axis a streamline sits once it has bent around a circle of
 * `radius`, given its distance when undisturbed. Solves
 * d * (1 - radius² / (across² + d²)) = away, which rises steadily outside the
 * circle, so halving the bracket always lands on the right root.
 */
function bendAround(across: number, away: number, radius: number) {
  const square = radius * radius;
  const crossSquare = across * across;
  let low = away;
  let high = away + radius;
  for (let i = 0; i < 12; i++) {
    const middle = (low + high) / 2;
    if (middle * (1 - square / (crossSquare + middle * middle)) < away) low = middle;
    else high = middle;
  }
  return high;
}
