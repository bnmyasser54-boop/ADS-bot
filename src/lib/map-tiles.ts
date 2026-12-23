import type { GameMap, Position } from "@/lib/bridge/types";

/** One sector of the game world, and what one picture of its map shows. */
export const SECTOR = 192;

export interface Tile extends Position {
  /** What the bot calls the picture. The position is its south-west corner. */
  name: string;
}

/** The pictures that cover this part of the world. */
export function tilesWithin(map: GameMap, from: Position, to: Position): Tile[] {
  const tiles: Tile[] = [];
  for (let row = Math.floor(from.y / SECTOR); row * SECTOR < to.y; row++) {
    for (let column = Math.floor(from.x / SECTOR); column * SECTOR < to.x; column++) {
      const name = map.tiles
        .replace("{x}", String(column + map.originX))
        .replace("{y}", String(row + map.originY));
      tiles.push({ name, x: column * SECTOR, y: row * SECTOR });
    }
  }
  return tiles;
}
