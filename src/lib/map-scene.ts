import type { Entity } from "@/lib/bridge/data";
import type { Pictures } from "@/lib/bridge/pictures";
import type { GameMap, Position, TrainingArea } from "@/lib/bridge/types";
import { distanceBetween } from "@/lib/format";
import { ease, nextMove, TELEPORT } from "@/lib/glide";
import { SECTOR, tilesWithin } from "@/lib/map-tiles";

/**
 * Draws the training map: raked sand that parts around the training area, with
 * the character as a dot. The lines are the streamlines of a flow around a
 * circle, which is why they close up smoothly when the area moves. The game's
 * own map comes up out of the sand as soon as its pictures are here, and what's
 * nearby walks on it.
 *
 * It only animates while something is changing, so an idle hub costs nothing.
 * There are two canvases. The ground (map, sand, water, shoreline) is expensive
 * and barely moves while the bot runs, so it redraws far less often than the
 * actors (the character, everyone around it and the ripples).
 */

export interface MapState {
  position: Position | null;
  area: TrainingArea | null;
  /** The game's map of this place. */
  map: GameMap | null;
  /** Who to show around the character. */
  nearby: Entity[];
  running: boolean;
  buffing: boolean;
  /** False jumps straight to each new state and never loops. */
  animated: boolean;
  /** How many times a second there are new positions. */
  rate: number;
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
  veil: string;
  monster: string;
  unique: string;
  party: string;
}

/** Someone on the map, on the way to where the game last said they were. */
interface Neighbor extends Position {
  entity: Entity;
  /** Fades in when they appear, and out once they're gone. */
  shown: number;
  gone: boolean;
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

// Milliseconds between redraws while only the wind moves, a pixel or so at a
// time. Transitions get every frame. See glide.ts for the actors.
const GROUND_INTERVAL = 150;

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
    map: null,
    nearby: [],
    running: false,
    buffing: false,
    animated: true,
    rate: 1,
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
  private readonly neighbors = new Map<number, Neighbor>();
  /** How far the game's map has come up out of the sand. */
  private land = 0;

  /** The game's map as it is on screen now, painted only when that changes. */
  private readonly picture = document.createElement("canvas").getContext("2d")!;
  private pictureView = "";
  private readonly tiles = new Map<string, HTMLImageElement>();
  private readonly unsubscribe: () => void;
  private readonly font: string;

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
    private readonly pictures: Pictures,
  ) {
    this.ground = ground.getContext("2d")!;
    this.actors = actors.getContext("2d")!;
    this.font = `500 12px ${getComputedStyle(label).fontFamily}`;
    this.unsubscribe = pictures.subscribe(this.repaint);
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
      previous.area.radius === state.area.radius &&
      previous.map?.tiles === state.map?.tiles;
    if (sameGround) this.drawActors();
    else this.draw();
  }

  resize(size: Size) {
    this.size = size;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    fitCanvas(this.ground, size.width, size.height, ratio);
    fitCanvas(this.picture, size.width, size.height, ratio);
    this.pictureView = "";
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
    this.repaint();
  }

  destroy() {
    this.unsubscribe();
    this.rest();
  }

  /** Something about the game's map is different: a picture came in, or the theme. */
  private repaint = () => {
    this.pictureView = "";
    if (this.state.animated) this.wake();
    else this.draw();
  };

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
    else if (pace === "slow") {
      this.timer = setTimeout(this.requestFrame, nextMove(this.state.rate));
    }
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
    if (this.followNeighbors(seconds)) slow = true;

    const land = this.hasLand ? 1 : 0;
    if (this.land !== land) {
      this.land = ease(this.land, land, 3.2, seconds);
      if (Math.abs(this.land - land) < 0.01) this.land = land;
      fast = true;
    }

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
    if (!this.player || distanceBetween(this.player, position) > TELEPORT) {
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

    // About one update behind, so everyone keeps moving until the next one.
    const pace = Math.max(6.5, this.state.rate);
    this.player.x = ease(this.player.x, position.x, pace, seconds);
    this.player.y = ease(this.player.y, position.y, pace, seconds);

    const tail = this.trail[this.trail.length - 1];
    if (!tail || distanceBetween(tail, this.player) > 0.9) {
      this.trail.push({ ...this.player });
      if (this.trail.length > TRAIL_LENGTH) this.trail.shift();
    }
    return true;
  }

  private followNeighbors(seconds: number) {
    this.meetNeighbors();
    const pace = Math.max(4, this.state.rate);
    let moving = false;
    for (const [id, neighbor] of this.neighbors) {
      const { entity, gone } = neighbor;
      const shown = gone ? 0 : 1;
      if (neighbor.shown !== shown) {
        neighbor.shown = ease(neighbor.shown, shown, 7, seconds);
        if (Math.abs(neighbor.shown - shown) < 0.02) neighbor.shown = shown;
        moving = true;
      }
      if (gone && !neighbor.shown) this.neighbors.delete(id);
      if (distanceBetween(neighbor, entity.position) > 0.03) {
        neighbor.x = ease(neighbor.x, entity.position.x, pace, seconds);
        neighbor.y = ease(neighbor.y, entity.position.y, pace, seconds);
        moving = true;
      }
    }
    return moving;
  }

  /** Matches the dots on the map with who the game says is there. */
  private meetNeighbors() {
    for (const neighbor of this.neighbors.values()) neighbor.gone = true;
    for (const entity of this.state.nearby) {
      const known = this.neighbors.get(entity.id);
      if (known && distanceBetween(known, entity.position) < TELEPORT) {
        known.entity = entity;
        known.gone = false;
      } else {
        this.neighbors.set(entity.id, { ...entity.position, entity, shown: 0, gone: false });
      }
    }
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
    this.neighbors.clear();
    this.meetNeighbors();
    for (const neighbor of this.neighbors.values()) neighbor.shown = 1;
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
    // Without motion there is no step that would bring the map up.
    if (!this.state.animated) {
      this.paintPicture();
      this.land = this.hasLand ? 1 : 0;
    }
    this.drawGround();
    this.drawActors();
  }

  private drawGround() {
    const { ground: context, ring } = this;
    context.clearRect(0, 0, this.size.width, this.size.height);
    this.paintPicture();
    this.drawSand(context, ring);
    this.drawLand(context);
    if (this.area) this.drawArea(context, ring);
    if (this.pulse !== null) this.drawPulse(context, ring, this.pulse);
  }

  private drawActors() {
    const { actors: context, ring } = this;
    context.clearRect(0, 0, this.size.width, this.size.height);
    if (this.area && this.energy > 0) this.drawRipples(context, ring);
    this.drawNeighbors(context);
    this.drawPlayer(context, ring);
  }

  /** Whether any picture of the game's map is on screen. */
  private get hasLand() {
    return [...this.tiles.values()].some((tile) => tile.complete && tile.naturalWidth > 0);
  }

  /** Puts the tiles of the game's map together, clear of the status text. */
  private paintPicture() {
    const { picture: context, scale, focus } = this;
    const { width, height } = this.size;
    const { map } = this.state;
    if (!map || !this.camera) {
      this.tiles.clear();
      return;
    }
    const view = [this.camera.x.toFixed(2), this.camera.y.toFixed(2), scale.toFixed(3), map.tiles].join();
    if (view === this.pictureView) return;
    this.pictureView = view;
    context.clearRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";

    const from = { x: this.camera.x - focus.x / scale, y: this.camera.y - (height - focus.y) / scale };
    const to = { x: from.x + width / scale, y: from.y + height / scale };
    const wanted = tilesWithin(map, from, to);
    const names = wanted.map(({ name }) => name);
    this.pictures.load(names);
    for (const name of this.tiles.keys()) if (!names.includes(name)) this.tiles.delete(name);

    for (const { name, x, y } of wanted) {
      const source = this.pictures.get(name);
      if (!source) continue;
      let image = this.tiles.get(name);
      if (!image) {
        image = new Image();
        image.onload = this.repaint;
        image.src = source;
        this.tiles.set(name, image);
      }
      if (!image.complete || !image.naturalWidth) continue;
      // Whole pixels, or thin seams show between the tiles.
      const corner = this.project({ x, y: y + SECTOR });
      const opposite = this.project({ x: x + SECTOR, y });
      const left = Math.round(corner.x);
      const top = Math.round(corner.y);
      context.drawImage(image, left, top, Math.round(opposite.x) - left, Math.round(opposite.y) - top);
    }

    context.save();
    context.globalCompositeOperation = "source-atop";
    context.fillStyle = this.palette.veil;
    context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = "destination-out";
    const reach = Math.min(width * 0.62, 560);
    const text = context.createRadialGradient(0, 0, 0, 0, 0, reach);
    text.addColorStop(0, "rgba(0,0,0,1)");
    text.addColorStop(0.45, "rgba(0,0,0,0.86)");
    text.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = text;
    context.fillRect(0, 0, reach, Math.min(reach, height));
    context.restore();
  }

  /** The game's map takes the place of the sand, which only stays as faint contours. */
  private drawLand(context: CanvasRenderingContext2D) {
    if (!this.land) return;
    const { width, height } = this.size;
    context.save();
    context.globalAlpha = this.land * 0.88;
    context.globalCompositeOperation = "destination-out";
    context.drawImage(this.picture.canvas, 0, 0, width, height);
    context.globalAlpha = this.land;
    context.globalCompositeOperation = "destination-over";
    context.drawImage(this.picture.canvas, 0, 0, width, height);
    context.restore();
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
    // Shallow over the game's map, so what's on the ground stays visible.
    context.globalAlpha = (0.62 + energy * 0.38) * (1 - this.land * 0.55);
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

  /** Everyone around the character, and how much HP the monsters have left. */
  private drawNeighbors(context: CanvasRenderingContext2D) {
    const { palette } = this;
    const { width, height, inset } = this.size;
    // The one being fought goes on top, then the party.
    const rank = ({ entity }: Neighbor) => (entity.selected ? 2 : entity.type === "party" ? 1 : 0);
    const neighbors = [...this.neighbors.values()].sort((left, right) => rank(left) - rank(right));

    context.save();
    context.font = this.font;
    context.textAlign = "center";
    context.lineJoin = "round";
    for (const neighbor of neighbors) {
      const { entity, shown } = neighbor;
      const spot = this.project(neighbor);
      if (spot.x < -8 || spot.x > width + 8 || spot.y < -8 || spot.y > height - inset + 8) continue;
      const party = entity.type === "party";
      const color = party ? palette.party : entity.unique ? palette.unique : palette.monster;
      const size = (entity.unique ? 5.5 : 4.25) * (0.5 + shown * 0.5);

      context.fillStyle = color;
      context.globalAlpha = shown * 0.22;
      circle(context, spot, size + 4);
      context.fill();
      context.globalAlpha = shown;
      circle(context, spot, size);
      context.fill();
      context.lineWidth = 1.25;
      context.strokeStyle = palette.markerEdge;
      context.stroke();
      if (entity.selected) {
        context.lineWidth = 1.5;
        context.strokeStyle = palette.marker;
        circle(context, spot, size + 4.5);
        context.stroke();
      }

      const top = spot.y - size - (entity.selected ? 14 : 10);
      if (entity.health !== null) {
        this.drawHealth(context, spot.x, top, entity.selected || entity.unique ? 32 : 22, entity.health);
      }
      if (party || entity.unique) {
        const line = entity.health === null ? top + 1 : top - 5;
        context.lineWidth = 3;
        context.strokeStyle = palette.markerEdge;
        context.strokeText(entity.name, spot.x, line);
        context.fillStyle = palette.marker;
        context.fillText(entity.name, spot.x, line);
      }
    }
    context.restore();
  }

  private drawHealth(context: CanvasRenderingContext2D, x: number, y: number, width: number, health: number) {
    const left = x - width / 2;
    context.fillStyle = this.palette.markerEdge;
    context.beginPath();
    context.roundRect(left - 1, y - 1, width + 2, 6, 3);
    context.fill();
    if (health <= 0) return;
    context.fillStyle = this.palette.monster;
    context.beginPath();
    context.roundRect(left, y, Math.max(4, (width * health) / 100), 4, 2);
    context.fill();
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
