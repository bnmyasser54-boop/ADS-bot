import { memo, useId, useState } from "react";
import {
  FlaskRound,
  Gem,
  MoveUpRight,
  Package,
  Pill,
  Scroll,
  Shirt,
  Sword,
  TestTubeDiagonal,
  type LucideIcon,
} from "lucide-react";

import {
  Chip,
  ConfirmButton,
  EmptyNote,
  Panel,
  Row,
  SelectField,
  Stack,
  Table,
  Td,
  Th,
  ToggleRow,
} from "@/components/fields";
import { GameIcon } from "@/components/GameIcon";
import { Meter } from "@/components/Meter";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useBot, useBotData } from "@/hooks/use-bot";
import { CONTAINERS, type ContainerId, type InventoryItem } from "@/lib/bridge/data";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const CONTAINER_LABELS: Record<ContainerId, string> = {
  inventory: "Inventory",
  equipment: "Equipment",
  jobEquipment: "Job equipment",
  avatars: "Avatars",
  grabPet: "Grab pet",
  fellowPet: "Fellow pet",
  jobTransport: "Job transport",
  specialty: "Specialty",
  storage: "Storage",
  guildStorage: "Guild storage",
};

const KIND_ICONS: Record<InventoryItem["kind"], LucideIcon> = {
  potion: FlaskRound,
  pill: Pill,
  scroll: Scroll,
  weapon: Sword,
  armor: Shirt,
  accessory: Gem,
  ammo: MoveUpRight,
  alchemy: TestTubeDiagonal,
  other: Package,
};

export const InventoryMenu = memo(function InventoryMenu() {
  const [id, setId] = useState<ContainerId>("inventory");
  const [slot, setSlot] = useState<number | null>(null);
  const { act } = useBot();
  const { containers } = useBotData();

  const container = containers[id];
  const item = container?.items.find((candidate) => candidate.slot === slot);
  const free = container ? container.capacity - container.items.length : 0;

  return (
    <Stack>
      <div role="group" aria-label="Where to look" className="flex flex-wrap gap-1.5">
        {CONTAINERS.map((option) => (
          <Chip
            key={option}
            pressed={option === id}
            count={containers[option]?.items.length}
            onClick={() => {
              setId(option);
              setSlot(null);
            }}
          >
            {CONTAINER_LABELS[option]}
          </Chip>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:gap-4 @min-[43rem]/main:grid-cols-[minmax(0,1fr)_18rem]">
        <Panel title={CONTAINER_LABELS[id]}>
          {!container && (
            <EmptyNote>
              {id === "storage" || id === "guildStorage"
                ? "Open it at the storage keeper once, then its items show up here."
                : "Nothing here right now."}
            </EmptyNote>
          )}
          {container && !container.items.length && <EmptyNote>Empty.</EmptyNote>}
          {container && container.items.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th className="text-right">Amount</Th>
                  <Th>Rarity</Th>
                </tr>
              </thead>
              <tbody>
                {container.items.map((option) => (
                  <ItemRow
                    key={option.slot}
                    item={option}
                    selected={option === item}
                    onSelect={() => setSlot(option.slot)}
                  />
                ))}
              </tbody>
            </Table>
          )}
        </Panel>

        <Stack>
          <Panel title="Space">
            <Meter
              label="Free slots"
              value={free}
              max={container?.capacity ?? 0}
              text={container ? `${free} / ${container.capacity}` : "–"}
              color="var(--primary)"
            />
            <div className="mt-2">
              <ToggleRow setting="inventory.autoSort" label="Auto sort" />
            </div>
            {id === "inventory" && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-1"
                disabled={!container?.items.length}
                onClick={() => act({ type: "sort-items", container: id }, "Sorting the inventory")}
              >
                Sort
              </Button>
            )}
          </Panel>
          {item && <ItemPanel key={`${id}-${item.slot}`} container={id} item={item} />}
        </Stack>
      </div>
    </Stack>
  );
});

function ItemRow({
  item,
  selected,
  onSelect,
}: {
  item: InventoryItem;
  selected: boolean;
  onSelect: () => void;
}) {
  const { itemsAtTrainplace, autoUseAccordingToPurpose } = useBot().config.inventory;
  const automatic =
    itemsAtTrainplace.includes(item.code) || autoUseAccordingToPurpose.includes(item.code);

  return (
    <tr data-selected={selected || undefined} className="group relative">
      <Td className="w-full py-1.5">
        <button
          type="button"
          aria-pressed={selected}
          onClick={onSelect}
          className="flex cursor-pointer items-center gap-3 rounded-sm text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
        >
          <GameIcon
            icon={item.icon}
            fallback={KIND_ICONS[item.kind]}
            rare={item.rarity !== "Normal"}
          />
          <span className="flex flex-wrap items-baseline gap-x-3">
            {item.name}
            {automatic && (
              <span className="text-[13px] whitespace-nowrap text-primary">used automatically</span>
            )}
          </span>
        </button>
      </Td>
      <Td className="text-right tabular-nums">{formatNumber(item.amount)}</Td>
      <Td className={cn("whitespace-nowrap", item.rarity === "Normal" ? "text-muted-foreground" : "text-sand")}>
        {item.rarity}
      </Td>
    </tr>
  );
}

/** Everything the bot's right-click menu offers for one item. */
function ItemPanel({ container, item }: { container: ContainerId; item: InventoryItem }) {
  const id = useId();
  const { config, update, act } = useBot();
  const { containers, reversePlaces } = useBotData();
  const { itemsAtTrainplace, autoUseAccordingToPurpose } = config.inventory;
  const { slot, code, name, reverse } = item;

  const toggled = (list: string[]) =>
    list.includes(code) ? list.filter((other) => other !== code) : [...list, code];

  return (
    <Panel
      title={name}
      action={
        <GameIcon
          icon={item.icon}
          fallback={KIND_ICONS[item.kind]}
          rare={item.rarity !== "Normal"}
          className="size-9 rounded-[9px]"
        />
      }
    >
      <div className="flex flex-wrap gap-2 pb-1.5">
        <Button
          type="button"
          size="sm"
          disabled={!item.usable || reverse || container !== "inventory"}
          onClick={() => act({ type: "use-item", container, slot }, `Used ${name}`)}
        >
          Use
        </Button>
        {container === "grabPet" ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => act({ type: "move-item", container, slot, to: "inventory" }, "Moved to player")}
          >
            Move to player
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={container !== "inventory" || !containers.grabPet}
            onClick={() => act({ type: "move-item", container, slot, to: "grabPet" }, "Moved to pet")}
          >
            Move to active pet
          </Button>
        )}
        <ConfirmButton
          question="Really drop?"
          disabled={!item.droppable || (container !== "inventory" && container !== "grabPet")}
          onConfirm={() => act({ type: "drop-item", container, slot }, `Dropped ${name}`)}
        >
          Drop
        </ConfirmButton>
      </div>

      {reverse && (
        <div className="grid gap-2 border-t py-2.5">
          <p className="text-[13px] text-muted-foreground">Use it to go to</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => act({ type: "reverse-return", slot, to: "recall" })}
          >
            Last recall position
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => act({ type: "reverse-return", slot, to: "death" })}
          >
            Last death position
          </Button>
          <SelectField
            label="Map location"
            value=""
            placeholder="Select map location"
            options={reversePlaces.map((place) => ({ value: place, label: place }))}
            onChange={(place) => act({ type: "reverse-return", slot, to: { place } }, `Going to ${place}`)}
            className="w-full"
          />
        </div>
      )}

      {container === "inventory" && (
        <div className="border-t pt-1.5">
          <Row label="Use item at training place" htmlFor={`${id}-place`}>
            <Switch
              id={`${id}-place`}
              checked={itemsAtTrainplace.includes(code)}
              onCheckedChange={() =>
                update({ inventory: { itemsAtTrainplace: toggled(itemsAtTrainplace) } })
              }
            />
          </Row>
          <Row label="Auto use according to purpose" htmlFor={`${id}-purpose`}>
            <Switch
              id={`${id}-purpose`}
              checked={autoUseAccordingToPurpose.includes(code)}
              onCheckedChange={() =>
                update({
                  inventory: { autoUseAccordingToPurpose: toggled(autoUseAccordingToPurpose) },
                })
              }
            />
          </Row>
        </div>
      )}
    </Panel>
  );
}
