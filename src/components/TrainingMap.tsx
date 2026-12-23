import { useEffect, useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";

import { useTheme } from "@/hooks/use-theme";
import type { Character, TrainingArea } from "@/lib/bridge/types";
import { distanceBetween, formatPosition } from "@/lib/format";
import { MapScene, type MapPalette } from "@/lib/map-scene";
import { cn } from "@/lib/utils";

interface TrainingMapProps {
  /** Whether the readings can be trusted right now. */
  online: boolean;
  character: Character | null;
  trainingArea: TrainingArea | null;
  running: boolean;
  buffing: boolean;
  /** From settings. The system's reduced motion preference also turns it off. */
  animate: boolean;
}

function readPalette(): MapPalette {
  const styles = getComputedStyle(document.documentElement);
  const read = (name: string) => styles.getPropertyValue(`--map-${name}`).trim();
  return {
    line: read("line"),
    shade: read("shade"),
    ring: read("ring"),
    waterCore: read("water-core"),
    waterEdge: read("water-edge"),
    marker: read("marker"),
    markerEdge: read("marker-edge"),
    aura: read("aura"),
  };
}

function describe(character: Character | null, area: TrainingArea | null) {
  if (!character) return "Training map. No character in game.";
  if (!area) return `Training map. ${character.name} is in game, no training area set.`;
  const distance = Math.round(distanceBetween(character.position, area));
  const where = distance > area.radius ? "outside" : "inside";
  return `Training map. ${character.name} is ${where} the training area, ${distance} from its center.`;
}

/** The map and the coordinates along its bottom edge. Fills its container. */
export function TrainingMap({
  online,
  character,
  trainingArea,
  running,
  buffing,
  animate,
}: TrainingMapProps) {
  const groundRef = useRef<HTMLCanvasElement>(null);
  const actorsRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDListElement>(null);
  const sceneRef = useRef<MapScene | null>(null);
  const { theme } = useTheme();
  const animated = !useReducedMotion() && animate;
  const position = character?.position ?? null;

  useLayoutEffect(() => {
    const ground = groundRef.current!;
    const readout = readoutRef.current!;
    const scene = new MapScene(ground, actorsRef.current!, labelRef.current!, readPalette());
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
  }, []);

  useLayoutEffect(() => {
    sceneRef.current?.setPalette(readPalette());
  }, [theme]);

  useEffect(() => {
    sceneRef.current?.update({ position, area: trainingArea, running, buffing, animated });
  }, [position, trainingArea, running, buffing, animated]);

  const distance =
    position && trainingArea ? Math.round(distanceBetween(position, trainingArea)) : null;
  const outside = distance !== null && trainingArea !== null && distance > trainingArea.radius;

  return (
    <>
      <div role="img" aria-label={describe(character, trainingArea)}>
        <canvas ref={groundRef} className="absolute inset-0 size-full" />
        <canvas ref={actorsRef} className="absolute top-0 left-0" />
      </div>
      <div
        ref={labelRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 text-xs font-medium whitespace-nowrap opacity-0 [text-shadow:0_0_5px_var(--map-marker-edge)]"
      >
        {character?.name}
      </div>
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

function Reading({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium tabular-nums">{value}</dd>
    </div>
  );
}
