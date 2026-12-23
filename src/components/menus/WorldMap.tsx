import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type PointerEvent } from "react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { useReducedMotion } from "motion/react";

import { Button } from "@/components/ui/button";
import { useBot } from "@/hooks/use-bot";
import { useTiles } from "@/hooks/use-pictures";
import type { Entity, NavMesh } from "@/lib/bridge/data";
import type { GameMap, Position, TrainingArea } from "@/lib/bridge/types";
import { Glider } from "@/lib/glide";
import { SECTOR } from "@/lib/map-tiles";
import { cn } from "@/lib/utils";

/** How much of the world is visible along the longer side, from close to far. */
const SPANS = [70, 110, 170, 260, 380];

interface WorldMapProps {
  player: Position;
  playerName: string;
  /** The game's own map of this place, under everything else. */
  map: GameMap | null;
  area: TrainingArea | null;
  entities: Entity[];
  walkScript: Position[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Left out while the character can't be sent anywhere. */
  onWalk?: (position: Position) => void;
  /** Shows this instead of what's nearby, and lets you drag the view around. */
  mesh: NavMesh | null;
}

const colorOf = ({ type, unique }: Entity) => {
  if (unique) return "var(--warning)";
  return {
    monster: "var(--hp)",
    player: "var(--mp)",
    party: "var(--primary)",
    npc: "var(--sand)",
    cos: "var(--muted-foreground)",
    portal: "var(--sand)",
  }[type];
};

/** World units, with north up. SVG counts down the page, so Y flips everywhere. */
export function WorldMap({
  player,
  playerName,
  map,
  area,
  entities,
  walkScript,
  selectedId,
  onSelect,
  onWalk,
  mesh,
}: WorldMapProps) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Position | null>(null);
  const [zoom, setZoom] = useState(3);
  const [offset, setOffset] = useState<Position>({ x: 0, y: 0 });
  const [longSide, setLongSide] = useState(700);

  const span = SPANS[zoom];
  /** One CSS pixel in world units, to keep marks the same size at every zoom. */
  const pixel = span / longSide;
  const center = mesh
    ? { x: player.x + offset.x, y: player.y + offset.y }
    : { x: player.x, y: player.y };
  const { pictures, mapRate } = useBot();
  const [glider] = useState(() => new Glider());
  glider.rate = mapRate;
  // While looking around, the view has to stay under the pointer.
  glider.still = useReducedMotion() === true || mesh !== null;
  const tiles = useTiles(pictures, map, center, span / 2 + 8);
  const moved = offset.x !== 0 || offset.y !== 0;

  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const observer = new ResizeObserver(() =>
      setLongSide(Math.max(svg.clientWidth, svg.clientHeight, 1)),
    );
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // React's own wheel listener is passive and couldn't stop the page from scrolling.
    const svg = svgRef.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) => limitZoom(current + Math.sign(event.deltaY)));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  function worldAt({ clientX, clientY }: { clientX: number; clientY: number }): Position {
    const matrix = svgRef.current!.getScreenCTM()!.inverse();
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix);
    return { x: center.x + point.x, y: center.y - point.y };
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag.current) return;
    const { x, y } = drag.current;
    drag.current = { x: event.clientX, y: event.clientY };
    setOffset({
      x: offset.x - (event.clientX - x) * pixel,
      y: offset.y + (event.clientY - y) * pixel,
    });
  }

  return (
    <div className="relative size-full overflow-hidden rounded-lg border bg-(image:--map-ground)">
      <svg
        ref={svgRef}
        role="img"
        aria-label={mesh ? `Navigation mesh of sector ${mesh.sector}` : `Map around ${playerName}`}
        viewBox={`${-span / 2} ${-span / 2} ${span} ${span}`}
        preserveAspectRatio="xMidYMid slice"
        className={cn(
          // On a layer of its own, or the page behind it is painted again for every step.
          "absolute inset-0 size-full touch-none will-change-transform select-none",
          mesh ? "cursor-grab active:cursor-grabbing" : onWalk && "cursor-crosshair",
        )}
        onClick={(event) => {
          if (!mesh) onWalk?.(worldAt(event));
        }}
        onPointerDown={(event) => {
          if (!mesh) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
      >
        <defs>
          <pattern id={`${id}-fine`} width={SECTOR / 8} height={SECTOR / 8} patternUnits="userSpaceOnUse">
            <path
              d={`M${SECTOR / 8} 0H0V${SECTOR / 8}`}
              fill="none"
              stroke="var(--map-line)"
              strokeOpacity={0.35}
              strokeWidth={pixel}
            />
          </pattern>
          <pattern id={`${id}-sector`} width={SECTOR} height={SECTOR} patternUnits="userSpaceOnUse">
            <path
              d={`M${SECTOR} 0H0V${SECTOR}`}
              fill="none"
              stroke="var(--map-line)"
              strokeWidth={pixel * 3}
            />
          </pattern>
        </defs>

        <Moving glider={glider} at={{ x: -center.x, y: -center.y }}>
          {tiles.map(({ name, source, x, y }) => (
            <image
              key={name}
              href={source}
              x={x}
              y={-y - SECTOR}
              // A little over the edge, or thin seams show between the tiles.
              width={SECTOR + pixel}
              height={SECTOR + pixel}
              preserveAspectRatio="none"
              className="animate-in duration-500 fade-in"
            />
          ))}
          {tiles.length > 0 && (
            <rect x={center.x - 400} y={-center.y - 400} width={800} height={800} fill="var(--map-veil)" />
          )}

          {/* The game's map needs no lines to find your way around. */}
          {(tiles.length ? [] : ["fine", "sector"]).map((grid) => (
            <rect
              key={grid}
              x={center.x - 400}
              y={-center.y - 400}
              width={800}
              height={800}
              fill={`url(#${id}-${grid})`}
            />
          ))}

          {mesh?.cells.map(({ x, y, width, height, blocked }) => (
            <rect
              key={`${x},${y}`}
              x={x}
              y={-y - height}
              width={width}
              height={height}
              fill={blocked ? "var(--hp)" : "var(--map-ring)"}
              fillOpacity={blocked ? 0.28 : 0.07}
              stroke="var(--map-ring)"
              strokeOpacity={0.5}
              strokeWidth={pixel}
            />
          ))}

          {area && !mesh && (
            <circle
              cx={area.x}
              cy={-area.y}
              r={area.radius}
              fill="var(--map-water-edge)"
              stroke="var(--map-ring)"
              strokeWidth={pixel * 1.75}
            />
          )}
          {!mesh && walkScript.length > 0 && (
            <polyline
              points={[player, ...walkScript].map(({ x, y }) => `${x},${-y}`).join(" ")}
              fill="none"
              stroke="var(--map-marker)"
              strokeOpacity={0.7}
              strokeWidth={pixel * 1.5}
              strokeDasharray={`${pixel * 3} ${pixel * 5}`}
              strokeLinecap="round"
            />
          )}

          {!mesh &&
            entities.map((entity) => {
              const selected = entity.id === selectedId;
              return (
                <Moving
                  key={entity.id}
                  glider={glider}
                  at={entity.position}
                  className="cursor-pointer"
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelect(entity.id);
                  }}
                >
                  <title>{entity.name}</title>
                  {/* A larger invisible target than the mark itself. */}
                  <circle r={pixel * 11} fill="transparent" />
                  {selected && (
                    <circle
                      r={pixel * 10}
                      fill="none"
                      stroke="var(--map-marker)"
                      strokeWidth={pixel * 1.5}
                    />
                  )}
                  <Mark entity={entity} pixel={pixel} />
                  {entity.health !== null && entity.health > 0 && (
                    <Health pixel={pixel} percent={entity.health} wide={entity.selected || entity.unique} />
                  )}
                  {(selected || entity.type === "party" || entity.unique) && (
                    <Name pixel={pixel} above={entity.health === null ? 13 : 23}>
                      {entity.name}
                    </Name>
                  )}
                </Moving>
              );
            })}

          <Moving glider={glider} at={player}>
            <circle r={pixel * 11} fill="var(--map-marker)" fillOpacity={0.18} />
            <circle
              r={pixel * 5.5}
              fill="var(--map-marker)"
              stroke="var(--map-marker-edge)"
              strokeWidth={pixel * 2}
            />
            {!mesh && <Name pixel={pixel}>{playerName}</Name>}
          </Moving>
        </Moving>
      </svg>

      <div className="absolute right-2.5 bottom-2.5 flex gap-1.5">
        {mesh && moved && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="frosted"
            onClick={() => setOffset({ x: 0, y: 0 })}
          >
            <LocateFixed />
            Reset to player
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label="Zoom out"
          className="frosted"
          disabled={zoom === SPANS.length - 1}
          onClick={() => setZoom(limitZoom(zoom + 1))}
        >
          <Minus />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label="Zoom in"
          className="frosted"
          disabled={zoom === 0}
          onClick={() => setZoom(limitZoom(zoom - 1))}
        >
          <Plus />
        </Button>
      </div>
    </div>
  );
}

const limitZoom = (zoom: number) => Math.min(SPANS.length - 1, Math.max(0, zoom));

/** A group that walks to where it belongs instead of jumping there. */
function Moving({ glider, at, ...props }: { glider: Glider; at: Position } & ComponentProps<"g">) {
  const ref = useRef<SVGGElement>(null);
  const { x, y } = at;
  useLayoutEffect(() => glider.send(ref.current!, { x, y }), [glider, x, y]);
  useLayoutEffect(() => {
    const element = ref.current!;
    return () => glider.forget(element);
  }, [glider]);
  return <g ref={ref} {...props} />;
}

/** Shape as well as color, so types can be told apart without either. */
function Mark({ entity, pixel }: { entity: Entity; pixel: number }) {
  const look = {
    fill: colorOf(entity),
    stroke: "var(--map-marker-edge)",
    strokeWidth: pixel * 1.25,
  };
  const size = pixel * (entity.unique ? 6 : 4.5);

  if (entity.type === "npc") {
    return <rect x={-size} y={-size} width={size * 2} height={size * 2} {...look} />;
  }
  if (entity.type === "portal") {
    const reach = size * 1.4;
    return <path d={`M0 ${-reach}L${reach} 0L0 ${reach}L${-reach} 0Z`} {...look} />;
  }
  return <circle r={entity.type === "cos" ? size * 0.7 : size} {...look} />;
}

/** What a monster has left, on the same small bar as on the Dashboard. */
function Health({ pixel, percent, wide }: { pixel: number; percent: number; wide: boolean }) {
  const width = wide ? 32 : 22;
  const top = wide ? -18 : -15;
  return (
    <g className="pointer-events-none">
      <rect
        x={pixel * (-width / 2 - 1)}
        y={pixel * (top - 1)}
        width={pixel * (width + 2)}
        height={pixel * 6}
        rx={pixel * 3}
        fill="var(--map-marker-edge)"
      />
      <rect
        x={(pixel * -width) / 2}
        y={pixel * top}
        width={pixel * Math.max(4, (width * percent) / 100)}
        height={pixel * 4}
        rx={pixel * 2}
        fill="var(--hp)"
        style={{ transition: "width 400ms ease-out" }}
      />
    </g>
  );
}

function Name({ pixel, above = 13, children }: { pixel: number; above?: number; children: string }) {
  return (
    <text
      // Scaled, as the browser spaces words badly at font sizes of a few world units.
      transform={`scale(${pixel})`}
      y={-above}
      textAnchor="middle"
      fontSize={12}
      fontWeight={500}
      fill="var(--map-marker)"
      stroke="var(--map-marker-edge)"
      strokeWidth={3}
      strokeLinejoin="round"
      paintOrder="stroke"
      className="pointer-events-none"
    >
      {children}
    </text>
  );
}
