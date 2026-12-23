import { memo, useMemo, useState } from "react";

import {
  EmptyNote,
  Panel,
  SelectField,
  Table,
  Td,
  Th,
  ToggleRow,
  type Option,
} from "@/components/fields";
import { WorldMap } from "@/components/menus/WorldMap";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useBot, useBotData, useBotStatus } from "@/hooks/use-bot";
import { useSlowly } from "@/hooks/use-slowly";
import type { Entity, EntityType } from "@/lib/bridge/data";
import { formatPosition } from "@/lib/format";
import { cn } from "@/lib/utils";

const FILTERS: Option<Filter>[] = [
  { value: "monster", label: "Monsters" },
  { value: "player", label: "Players" },
  { value: "party", label: "Party" },
  { value: "npc", label: "NPCs" },
  { value: "cos", label: "COS" },
  { value: "portal", label: "Portals" },
  { value: "all", label: "All" },
];

const TYPE_LABELS: Record<EntityType, string> = {
  monster: "Monster",
  player: "Player",
  party: "Party member",
  npc: "NPC",
  cos: "COS",
  portal: "Teleport",
};

/** There is no room for it while the list is a narrow column next to the map. */
const TYPE_COLUMN = "@min-[43rem]/main:@max-[62rem]/main:hidden";

type Filter = EntityType | "all";

const matching = (entities: Entity[], filter: Filter) =>
  entities.filter(({ type }) => filter === "all" || type === filter);

export const MapMenu = memo(function MapMenu() {
  const [view, setView] = useState<"minimap" | "mesh">("minimap");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const { running, act } = useBot();
  const { walkScript, navMesh } = useBotData();
  const { character, trainingArea, entities } = useBotStatus();

  const listed = useSlowly(entities);

  const shown = useMemo(() => matching(entities, filter), [entities, filter]);
  const selected = shown.find(({ id }) => id === selectedId);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:gap-4 @min-[43rem]/main:h-full @min-[43rem]/main:min-h-[27rem] @min-[43rem]/main:grid-cols-[minmax(0,1fr)_19rem] @min-[62rem]/main:grid-cols-[minmax(0,1fr)_24rem]">
      <Card className="min-h-0 gap-3 px-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Segmented
            size="sm"
            label="Map view"
            value={view}
            options={[
              { value: "minimap", label: "Minimap" },
              { value: "mesh", label: "NavMesh viewer" },
            ]}
            onChange={setView}
          />
          {character && (
            <p className="pr-1 text-[13px] text-muted-foreground tabular-nums">
              {view === "mesh" && navMesh
                ? `Sector ${navMesh.sector}`
                : `${character.region}, ${formatPosition(character.position)}`}
            </p>
          )}
        </div>
        <div className="h-[60dvh] min-h-64 @min-[43rem]/main:h-auto @min-[43rem]/main:flex-1">
          {character ? (
            <WorldMap
              player={character.position}
              playerName={character.name}
              map={character.map}
              area={trainingArea}
              entities={shown}
              walkScript={walkScript}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onWalk={running ? undefined : (position) => act({ type: "walk-to", position })}
              mesh={view === "mesh" ? navMesh : null}
            />
          ) : (
            <EmptyNote>The map needs a character in game.</EmptyNote>
          )}
        </div>
        <p className="px-1 text-[13px] text-muted-foreground">
          {view === "mesh"
            ? navMesh
              ? "Drag to look around. Red cells can't be walked on."
              : "The bot has no navigation mesh for this place, so this is the minimap."
            : running
              ? "Stop the bot to walk by clicking the map."
              : "Click the map to walk there."}
        </p>
      </Card>

      <div className="flex min-h-0 flex-col gap-3 lg:gap-4">
        <Panel
          title="Nearby"
          className="min-h-0 flex-1"
          action={
            <SelectField
              label="Show"
              value={filter}
              options={FILTERS}
              onChange={setFilter}
              className="w-32"
            />
          }
        >
          <div className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2 max-md:max-h-80">
            <NearbyList entities={listed} filter={filter} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
          {selected && (
            <div className="mt-2.5 flex items-center justify-between gap-3 border-t pt-2.5">
              <span className="truncate font-medium">{selected.name}</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={running}
                onClick={() => act({ type: "walk-to", position: selected.position })}
              >
                Walk there
              </Button>
            </div>
          )}
        </Panel>
        <Panel title="Options" className="shrink-0">
          <ToggleRow setting="map.enableCollisionDetection" label="Enable collision detection" />
          <ToggleRow
            setting="map.autoSelectUniqueOnMap"
            label="Automatically select uniques"
            hint="Not while the bot is active. To attack them then, set Avoidance in Training."
          />
        </Panel>
      </div>
    </div>
  );
});

interface NearbyListProps {
  entities: Entity[];
  filter: Filter;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}

const NearbyList = memo(function NearbyList({ entities, filter, selectedId, onSelect }: NearbyListProps) {
  const shown = useMemo(() => matching(entities, filter), [entities, filter]);
  if (!shown.length) return <EmptyNote>Nothing of this kind nearby.</EmptyNote>;

  return (
    <Table>
      <thead>
        <tr>
          <Th>Name</Th>
          <Th className={TYPE_COLUMN}>Type</Th>
          <Th>Level</Th>
          <Th className="text-right">Position</Th>
        </tr>
      </thead>
      <tbody>
        {shown.map(({ id, name, type, level, position }) => (
          <tr key={id} data-selected={id === selectedId || undefined} className="group relative text-[13px]">
            <Td className="w-full py-1.5 whitespace-nowrap">
              <button
                type="button"
                aria-pressed={id === selectedId}
                onClick={() => onSelect(id === selectedId ? null : id)}
                className="cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
              >
                {name}
              </button>
            </Td>
            <Td className={cn("py-1.5 whitespace-nowrap text-muted-foreground", TYPE_COLUMN)}>{TYPE_LABELS[type]}</Td>
            <Td className="py-1.5 tabular-nums">{level || "–"}</Td>
            <Td className="py-1.5 text-right whitespace-nowrap tabular-nums">{formatPosition(position)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
});
