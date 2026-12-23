import { useEffect, useState } from "react";
import { ChevronDown, Package, Search, User } from "lucide-react";

import { Chip, EmptyNote, NumberField, Panel, Table, Td, Th } from "@/components/fields";
import { GameIcon } from "@/components/GameIcon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useBot } from "@/hooks/use-bot";
import type { ShoppingConfig } from "@/lib/bridge/config";
import type { ItemFilter, ItemPage } from "@/lib/bridge/data";
import { plural } from "@/lib/format";

const NO_FILTER: ItemFilter = {
  name: "",
  gender: [],
  race: [],
  rareOnly: false,
  degreeFrom: 0,
  degreeTo: 0,
  armor: [],
  slots: [],
  kinds: [],
};

type ListKey = "gender" | "race" | "armor" | "slots" | "kinds";

const GROUPS: { title: string; key: ListKey; options: Record<string, string> }[] = [
  { title: "Gender", key: "gender", options: { male: "Male", female: "Female" } },
  { title: "Race", key: "race", options: { chinese: "Chinese", european: "European" } },
  { title: "Clothes", key: "armor", options: { clothes: "Clothes", light: "Light", heavy: "Heavy" } },
  {
    title: "Clothes for",
    key: "slots",
    options: {
      head: "Head",
      shoulder: "Shoulder",
      chest: "Chest",
      legs: "Leg",
      hand: "Hand",
      boots: "Boot",
    },
  },
  {
    title: "Accessories",
    key: "kinds",
    options: { ring: "Ring", necklace: "Necklace", earring: "Earring" },
  },
  {
    title: "Weapons",
    key: "kinds",
    options: {
      blade: "Blade",
      sword: "Sword",
      glaive: "Glaive",
      spear: "Spear",
      bow: "Bow",
      shield: "Shield",
      sword1h: "1H sword",
      sword2h: "2H sword",
      axe: "Axe",
      dagger: "Dagger",
      crossbow: "X-bow",
      staff: "Staff",
      clericRod: "C-rod",
      warlockRod: "W-rod",
      harp: "Harp",
    },
  },
  {
    title: "Others",
    key: "kinds",
    options: { quest: "Quest", coin: "Coin", ammo: "Ammo", alchemy: "Alchemy", other: "Other" },
  },
];

type Rule =
  | "pickup"
  | "pickup-character"
  | "sell"
  | "store"
  | "dont-pickup"
  | "dont-sell"
  | "dont-store";

/** The lists after applying `rule` to `codes`. */
function withRule(lists: ShoppingConfig, codes: string[], rule: Rule): Partial<ShoppingConfig> {
  const plus = (list: string[]) => [...new Set([...list, ...codes])];
  const minus = (list: string[]) => list.filter((code) => !codes.includes(code));
  const { pickupList, pickupOnlyCharacter, sellList, storeList } = lists;

  switch (rule) {
    case "pickup":
      return { pickupList: plus(pickupList), pickupOnlyCharacter: minus(pickupOnlyCharacter) };
    case "pickup-character":
      return { pickupList: plus(pickupList), pickupOnlyCharacter: plus(pickupOnlyCharacter) };
    case "sell":
      return { sellList: plus(sellList) };
    case "store":
      return { storeList: plus(storeList) };
    case "dont-pickup":
      return { pickupList: minus(pickupList), pickupOnlyCharacter: minus(pickupOnlyCharacter) };
    case "dont-sell":
      return { sellList: minus(sellList) };
    case "dont-store":
      return { storeList: minus(storeList) };
  }
}

/** Finds items and decides what the bot picks up, sells and stores. */
export function ItemFilterTab() {
  const { config, update, searchItems } = useBot();
  const { shopping } = config;
  const [filter, setFilter] = useState(NO_FILTER);
  const [page, setPage] = useState<ItemPage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let outdated = false;
    // A short wait, so typing doesn't ask the bot for every letter.
    const timer = setTimeout(async () => {
      try {
        const result = await searchItems(filter);
        if (outdated) return;
        setPage(result);
        setProblem(null);
      } catch (cause) {
        if (outdated) return;
        setPage(null);
        setProblem(cause instanceof Error ? cause.message : String(cause));
      }
    }, 250);
    return () => {
      outdated = true;
      clearTimeout(timer);
    };
  }, [filter, searchItems]);

  const change = (next: Partial<ItemFilter>) => setFilter({ ...filter, ...next });
  const toggle = (key: ListKey, value: string) =>
    change({
      [key]: filter[key].includes(value)
        ? filter[key].filter((other) => other !== value)
        : [...filter[key], value],
    });
  const apply = (codes: string[], rule: Rule) =>
    update({ shopping: withRule(shopping, codes, rule) });
  const applyToAll = (rule: Rule) => apply(page?.items.map(({ code }) => code) ?? [], rule);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:gap-4 @min-[43rem]/main:grid-cols-[16rem_minmax(0,1fr)]">
      <Panel
        title="Filter"
        action={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-mr-2"
            disabled={filter === NO_FILTER}
            onClick={() => setFilter(NO_FILTER)}
          >
            Reset
          </Button>
        }
      >
        <div className="relative mt-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search items"
            placeholder="Search"
            value={filter.name}
            onChange={(event) => change({ name: event.target.value })}
            className="h-8 pl-8 md:text-[13px]"
          />
        </div>
        <div className="grid gap-3.5 pt-3.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <span className="w-full">Degree, 0 means any</span>
            <NumberField
              label="Lowest degree"
              value={filter.degreeFrom}
              min={0}
              max={100}
              onChange={(degreeFrom) => change({ degreeFrom })}
            />
            to
            <NumberField
              label="Highest degree"
              value={filter.degreeTo}
              min={0}
              max={100}
              onChange={(degreeTo) => change({ degreeTo })}
            />
          </div>
          <div>
            <Chip pressed={filter.rareOnly} onClick={() => change({ rareOnly: !filter.rareOnly })}>
              Rare (Sox)
            </Chip>
          </div>
          {GROUPS.map(({ title, key, options }) => (
            <div key={title} role="group" aria-label={title} className="grid gap-1.5">
              <p className="text-[13px] text-muted-foreground">{title}</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(options).map(([value, label]) => (
                  <Chip
                    key={value}
                    pressed={filter[key].includes(value)}
                    onClick={() => toggle(key, value)}
                  >
                    {label}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title={page ? plural(page.total, "item") : "Items"}
        action={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" size="sm" disabled={!page?.items.length}>
                For all shown
                <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => applyToAll("pickup")}>Pickup</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyToAll("pickup-character")}>
                Pickup only character
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyToAll("sell")}>Sell</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyToAll("store")}>Store</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => applyToAll("dont-pickup")}>
                Don&apos;t pickup
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyToAll("dont-sell")}>
                Don&apos;t sell
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => applyToAll("dont-store")}>
                Don&apos;t store
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
        note={
          page && page.total > page.items.length
            ? `Showing the first ${page.items.length}. Narrow the filter to see the rest.`
            : undefined
        }
      >
        {problem ? (
          <EmptyNote>The search didn&apos;t work. {problem}</EmptyNote>
        ) : page && !page.items.length ? (
          <EmptyNote>No items match this filter.</EmptyNote>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Level</Th>
                <Th>Gender</Th>
                <Th>Pickup</Th>
                <Th className="text-center">Sell</Th>
                <Th className="text-center">Store</Th>
              </tr>
            </thead>
            <tbody>
              {page?.items.map(({ code, name, icon, level, gender }) => {
                const pickup = shopping.pickupList.includes(code);
                const alone = pickup && shopping.pickupOnlyCharacter.includes(code);
                return (
                  <tr key={code} className="group">
                    <Td className="w-full min-w-40 py-1.5">
                      <span className="flex items-center gap-3">
                        <GameIcon icon={icon} fallback={Package} />
                        {name}
                      </span>
                    </Td>
                    <Td className="tabular-nums">{level}</Td>
                    <Td className="text-muted-foreground">{gender ?? "–"}</Td>
                    <Td className="py-1">
                      <span className="flex items-center gap-1.5">
                        <Checkbox
                          aria-label={`Pickup ${name}`}
                          checked={pickup}
                          onCheckedChange={() => apply([code], pickup ? "dont-pickup" : "pickup")}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-pressed={alone}
                          aria-label={`Only the character picks up ${name}`}
                          title="Pickup only character"
                          onClick={() => apply([code], alone ? "pickup" : "pickup-character")}
                          className={alone ? "bg-primary/14 text-primary" : "opacity-45"}
                        >
                          <User />
                        </Button>
                      </span>
                    </Td>
                    <Td className="text-center">
                      <Checkbox
                        aria-label={`Sell ${name}`}
                        className="align-middle"
                        checked={shopping.sellList.includes(code)}
                        onCheckedChange={(on) => apply([code], on ? "sell" : "dont-sell")}
                      />
                    </Td>
                    <Td className="text-center">
                      <Checkbox
                        aria-label={`Store ${name}`}
                        className="align-middle"
                        checked={shopping.storeList.includes(code)}
                        onCheckedChange={(on) => apply([code], on ? "store" : "dont-store")}
                      />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
