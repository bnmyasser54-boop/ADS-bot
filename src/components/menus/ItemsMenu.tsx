import { memo, useMemo, useState } from "react";
import { Check, Package, Plus, Search, X } from "lucide-react";

import {
  Chip,
  Columns,
  EmptyNote,
  IconButton,
  NumberField,
  Panel,
  Stack,
  ToggleRow,
} from "@/components/fields";
import { GameIcon } from "@/components/GameIcon";
import { ItemFilterTab } from "@/components/menus/ItemFilterTab";
import { Segmented } from "@/components/Segmented";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useBot, useBotData } from "@/hooks/use-bot";
import { STORES, type Store } from "@/lib/bridge/config";
import type { Product } from "@/lib/bridge/data";

const STORE_LABELS: Record<Store, string> = {
  potion: "Potion trader",
  stable: "Stable keeper",
  protector: "Protector trader",
  weapon: "Weapon trader",
  accessory: "Accessory trader",
};

const TABS = [
  { value: "shopping", label: "Shopping" },
  { value: "filter", label: "Item filter" },
  { value: "pickup", label: "Pickup settings" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export const ItemsMenu = memo(function ItemsMenu() {
  const [tab, setTab] = useState<Tab>("shopping");

  return (
    <Stack>
      <Segmented
        label="Item menus"
        value={tab}
        options={[...TABS]}
        onChange={setTab}
        className="w-fit"
      />
      {tab === "shopping" && <Shopping />}
      {tab === "filter" && <ItemFilterTab />}
      {tab === "pickup" && <PickupSettings />}
    </Stack>
  );
});

function Shopping() {
  const [store, setStore] = useState<Store>("potion");
  const [query, setQuery] = useState("");
  const [showEquipment, setShowEquipment] = useState(false);
  const { config, update } = useBot();
  const { shops } = useBotData();
  const { lists } = config.shopping;
  const list = lists[store];

  const products = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return shops[store].filter(
      ({ name, equipment }) =>
        (showEquipment || !equipment) && name.toLowerCase().includes(needle),
    );
  }, [shops, store, query, showEquipment]);

  const setList = (next: typeof list) =>
    update({ shopping: { lists: { ...lists, [store]: next } } });
  const add = ({ code, equipment }: Product) =>
    setList([...list, { code, amount: equipment ? 1 : 100 }]);

  return (
    <>
      <div role="group" aria-label="Store" className="flex flex-wrap gap-1.5">
        {STORES.map((option) => (
          <Chip
            key={option}
            pressed={option === store}
            count={lists[option].length || undefined}
            onClick={() => setStore(option)}
          >
            {STORE_LABELS[option]}
          </Chip>
        ))}
      </div>

      <Columns>
        <Panel
          title="For sale"
          action={
            <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
              Show equipment
              <Switch checked={showEquipment} onCheckedChange={setShowEquipment} />
            </label>
          }
        >
          <div className="relative mt-1 mb-2">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Search this store"
              placeholder="Search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-8 pl-8 md:text-[13px]"
            />
          </div>
          {products.length ? (
            <ul className="-mx-2 max-h-[30rem] overflow-y-auto">
              {products.map((product) => {
                const listed = list.some(({ code }) => code === product.code);
                return (
                  <li
                    key={product.code}
                    className="flex h-10 items-center gap-3 rounded-md pr-1 pl-2 transition-colors hover:bg-muted"
                  >
                    <GameIcon icon={product.icon} fallback={Package} />
                    <span className="min-w-0 flex-1 truncate">{product.name}</span>
                    {listed ? (
                      <span className="grid size-7 place-items-center text-primary">
                        <Check role="img" aria-label="On the list" className="size-3.5" />
                      </span>
                    ) : (
                      <IconButton
                        label={`Add ${product.name} to shopping list`}
                        icon={Plus}
                        onClick={() => add(product)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyNote>
              {query
                ? "Nothing here by that name."
                : shops[store].length
                  ? "This store only sells equipment."
                  : "The bot has no products for this store."}
            </EmptyNote>
          )}
        </Panel>

        <Stack>
          <Panel title="Shopping list">
            {list.length ? (
              <ul className="grid gap-0.5">
                {list.map((entry) => {
                  const product = shops[store].find(({ code }) => code === entry.code);
                  const name = product?.name ?? entry.code;
                  return (
                    <li key={entry.code} className="flex min-h-10 items-center gap-2">
                      <GameIcon icon={product?.icon} fallback={Package} className="mr-1" />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      <NumberField
                        label={`How many ${name}`}
                        value={entry.amount}
                        min={1}
                        max={10000}
                        onChange={(amount) =>
                          setList(
                            list.map((other) => (other === entry ? { ...entry, amount } : other)),
                          )
                        }
                      />
                      <IconButton
                        label={`Remove ${name}`}
                        icon={X}
                        className="-mr-1.5"
                        onClick={() => setList(list.filter((other) => other !== entry))}
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyNote>Nothing to buy from the {STORE_LABELS[store].toLowerCase()}.</EmptyNote>
            )}
          </Panel>
          <Panel title="General setup">
            <ToggleRow setting="shopping.enabled" label="Automatically run when in town" />
            <ToggleRow setting="shopping.repairGear" label="Automatically repair all gear" />
            <ToggleRow setting="shopping.sellPetItems" label="Sell items from pet" />
            <ToggleRow setting="shopping.storePetItems" label="Store items from pet" />
          </Panel>
        </Stack>
      </Columns>
    </>
  );
}

function PickupSettings() {
  return (
    <Columns>
      <Panel title="General">
        <ToggleRow setting="pickup.useAbilityPet" label="Use ability pet to pickup items" />
        <ToggleRow setting="pickup.justPickMyItems" label="Just pick my items" />
        <ToggleRow
          setting="pickup.pickupInBerzerk"
          label="Don't pickup items in berserk mode"
          inverted
        />
        <ToggleRow
          setting="pickup.pickupWhileBotting"
          label="Don't pickup items while botting"
          inverted
        />
      </Panel>
      <Panel title="Options">
        <ToggleRow setting="pickup.pickupGold" label="Pickup gold" />
        <ToggleRow setting="pickup.pickupBlueItems" label="Always pickup blue items" />
        <ToggleRow setting="pickup.pickupQuestItems" label="Pickup quest items" />
        <ToggleRow setting="pickup.pickupRareItems" label="Always pickup rare items" />
        <ToggleRow setting="pickup.pickupAnyEquips" label="Pickup all equip items" />
        <ToggleRow setting="pickup.pickupEverything" label="Pickup everything" />
      </Panel>
    </Columns>
  );
}
