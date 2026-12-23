import { useEffect, useMemo, useReducer, useSyncExternalStore } from "react";

import type { Pictures } from "@/lib/bridge/pictures";
import type { GameMap, Position } from "@/lib/bridge/types";
import { tilesWithin } from "@/lib/map-tiles";

/** One picture as an address for an image. Null until it's here, or when there is none. */
export function usePicture(pictures: Pictures, name: string | null) {
  useEffect(() => {
    if (name) pictures.load([name]);
  }, [pictures, name]);

  return useSyncExternalStore(pictures.subscribe, () => (name && pictures.get(name)) || null);
}

/** The game's map around a place, as far as its pictures are here. */
export function useTiles(pictures: Pictures, map: GameMap | null, { x, y }: Position, reach: number) {
  const [arrived, arrive] = useReducer((count: number) => count + 1, 0);
  useEffect(() => pictures.subscribe(arrive), [pictures]);

  // Moving within the same tiles changes nothing.
  const tiles = map
    ? tilesWithin(map, { x: x - reach, y: y - reach }, { x: x + reach, y: y + reach })
    : [];
  const names = tiles.map(({ name }) => name).join("\n");
  useEffect(() => {
    if (names) pictures.load(names.split("\n"));
  }, [pictures, names]);

  return useMemo(
    () =>
      tiles.flatMap((tile) => {
        const source = pictures.get(tile.name);
        return source ? [{ ...tile, source }] : [];
      }),
    // `names` stands for `tiles`, which is a new list every time.
    [pictures, names, arrived],
  );
}
