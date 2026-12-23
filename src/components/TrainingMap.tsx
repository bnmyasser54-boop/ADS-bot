import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "motion/react";

import { useTheme } from "@/hooks/use-theme";
import type { Entity } from "@/lib/bridge/data";
import type { Pictures } from "@/lib/bridge/pictures";
import type { Character, TrainingArea } from "@/lib/bridge/types";
import { distanceBetween, formatPosition, plural } from "@/lib/format";
import { MapScene, type MapPalette } from "@/lib/map-scene";
import { cn } from "@/lib/utils";

interface TrainingMapProps {
  /** Whether the readings can be trusted right now. */
  online: boolean;
  character: Character | null;
  trainingArea: TrainingArea | null;
  /** What the game shows around the character. The map takes monsters and party. */
  entities: Entity[];
  pictures: Pictures;
  running: boolean;
  buffing: boolean;
  /** From settings. The system's reduced motion preference also turns it off. */
  animate: boolean;
  /** How many times a second there are new positions. */
  rate: number;
}

function readPalette(): MapPalette {
  const styles = getComputedStyle(document.documentElement);
  const color = (name: string) => styles.getPropertyValue(`--${name}`).trim();
  const read = (name: string) => color(`map-${name}`);
  return {
    line: read("line"),
    shade: read("shade"),
    ring: read("ring"),
    waterCore: read("water-core"),
    waterEdge: read("water-edge"),
    marker: read("marker"),
    markerEdge: read("marker-edge"),
    aura: read("aura"),
    veil: read("veil"),
    // The same colors as on the Map page.
    monster: color("hp"),
    unique: color("warning"),
    party: color("primary"),
  };
}

function describe(character: Character | null, area: TrainingArea | null, nearby: string) {
  if (!character) return "Training map. No character in game.";
  if (!area) return `Training map. ${character.name} is in game, no training area set. ${nearby}`;
  const distance = Math.round(distanceBetween(character.position, area));
  const where = distance > area.radius ? "outside" : "inside";
  return `Training map. ${character.name} is ${where} the training area, ${distance} from its center. ${nearby}`;
}

/** The map and the coordinates along its bottom edge. Fills its container. */
export function TrainingMap({
  online,
  character,
  trainingArea,
  entities,
  pictures,
  running,
  buffing,
  animate,
  rate,
}: TrainingMapProps) {
  const groundRef = useRef<HTMLCanvasElement>(null);
  const actorsRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDListElement>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const { theme } = useTheme();
  const animated = !useReducedMotion() && animate;
  const position = character?.position ?? null;
  const map = character?.map ?? null;

  const { nearby, monsters, party } = useMemo(() => {
    // One that just died is only waiting to disappear.
    const monsters = entities.filter(({ type, health }) => type === "monster" && health !== 0);
    const party = entities.filter(({ type }) => type === "party");
    return { nearby: [...monsters, ...party], monsters: monsters.length, party: party.length };
  }, [entities]);

  useLayoutEffect(() => {
    const ground = groundRef.current!;
    const readout = readoutRef.current!;
    const scene = new MapScene(ground, actorsRef.current!, labelRef.current!, readPalette(), pictures);
    sceneRef.current = scene;

    const measure = () =>
      scene.resize({
        width: ground.clientWidth,
        height: ground.clientHeight,
        inset: readout.offsetHeight + 24,
      });
    const observer = new ResizeObserver(measure);
    observer.observe(ground);
    observer.observe(readout);

    return () => {
      observer.disconnect();
      scene.destroy();
      sceneRef.current = null;
    };
  }, [pictures]);

  useLayoutEffect(() => {
    sceneRef.current?.setPalette(readPalette());
  }, [theme]);

  useEffect(() => {
    sceneRef.current?.update({
      position,
      area: trainingArea,
      map,
      nearby,
      running,
      buffing,
      animated,
      rate,
    });
  }, [pictures, position, trainingArea, map, nearby, running, buffing, animated, rate]);

  const distance =
    position && trainingArea ? Math.round(distanceBetween(position, trainingArea)) : null;
  const outside = distance !== null && trainingArea !== null && distance > trainingArea.radius;

  return (
    <>
      <div role="img" aria-label={describe(character, trainingArea, `${plural(monsters, "monster")} and ${plural(party, "party member")} nearby.`)}>
        <canvas ref={groundRef} className="absolute inset-0 size-full" />
        <canvas ref={actorsRef} className="absolute top-0 left-0" />
      </div>
      <div
        ref={labelRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 text-xs font-medium whitespace-nowrap opacity-0 [-webkit-text-stroke:3px_var(--map-marker-edge)] [paint-order:stroke_fill]"
      >
        {character?.name}
      </div>
      {character && (
        <ul aria-hidden="true" className="absolute top-3 right-3 flex flex-col items-end gap-1.5 @xl:flex-row">
          <Count color="bg-hp" count={monsters} noun="monster" />
          {party > 0 && <Count color="bg-primary" count={party} noun="party member" />}
        </ul>
      )}
      <dl
        ref={readoutRef}
        aria-hidden={!online}
        className={cn(
          "glass frosted absolute inset-x-3 bottom-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg px-4 py-2.5 transition-opacity duration-300 @md:grid-cols-4",
          !online && "opacity-0",
        )}
      >
        <Reading label="Position" value={position ? formatPosition(position) : "–"} />
        <Reading
          label="Area center"
          value={trainingArea ? formatPosition(trainingArea) : "Not set"}
        />
        <Reading label="Radius" value={trainingArea ? String(trainingArea.radius) : "–"} />
        <Reading
          label="From center"
          value={distance === null ? "–" : outside ? `${distance}, outside` : String(distance)}
        />
      </dl>
    </>
  );
}

/** Doubles as the legend for the dots. */
function Count({ color, count, noun }: { color: string; count: number; noun: string }) {
  return (
    // No blur here: it would be redone for every step of the dots below.
    <li className="flex h-7 items-center gap-2 rounded-full border bg-popover/80 px-3 text-[13px] tabular-nums">
      <span className={cn("size-2 rounded-full", color)} />
      {plural(count, noun)}
    </li>
  );
}

function Reading({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium tabular-nums">{value}</dd>
    </div>
  );
}
