/**
 * Pictures out of the game's own files: icons and the tiles of the map. The bot
 * reads them, so each one is asked for once and then kept.
 */
export interface Pictures {
  /** An address for an image. Null when the game has none, undefined until that's known. */
  get(name: string): string | null | undefined;
  /** Gets whatever isn't here yet. `subscribe` tells when it is. */
  load(names: string[]): void;
  /** Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** What the bot answered: base64 PNG by name, or null. */
export type ReadPictures = (names: string[]) => Promise<Record<string, string | null>>;

/** The plugin's limit too. A map tile is large, and the hub reads 8 MB at most. */
const PER_REQUEST = 16;
/** Everything a page wants comes in within a moment, so it goes out together. */
const GATHER_MS = 30;
const RETRY_MS = 4_000;
const MAX_RETRY_MS = 60_000;
/** Icons are tiny, but every tile of a long walk would add up. */
const MAX_TILES = 90;

const isTile = (name: string) => name.startsWith("minimap");

/** Outlives a reconnect and a switch between accounts. By bot. */
const kept = new Map<string, Map<string, string | null>>();

export function createPictures(bot: string, read: ReadPictures): Pictures {
  const pictures = kept.get(bot) ?? new Map<string, string | null>();
  kept.set(bot, pictures);

  const listeners = new Set<() => void>();
  const wanted = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading = false;
  let failures = 0;

  function schedule(ms: number) {
    if (reading || timer !== undefined || !wanted.size || !listeners.size) return;
    timer = setTimeout(() => {
      timer = undefined;
      void next();
    }, ms);
  }

  async function next() {
    reading = true;
    // What was asked for last is most likely what's on screen now.
    const names = [...wanted].slice(-PER_REQUEST);
    try {
      const reply = await read(names);
      for (const name of names) {
        const picture = reply[name];
        pictures.set(name, typeof picture === "string" ? `data:image/png;base64,${picture}` : null);
        wanted.delete(name);
      }
      failures = 0;
      forgetTiles();
      listeners.forEach((listener) => listener());
    } catch {
      // No connection, no game files open yet, or a plugin that can't do this.
      failures += 1;
    }
    reading = false;
    schedule(failures ? Math.min(RETRY_MS * 2 ** (failures - 1), MAX_RETRY_MS) : 0);
  }

  /** Lets go of the tiles that nothing has asked for in the longest time. */
  function forgetTiles() {
    const tiles = [...pictures.keys()].filter(isTile);
    for (const name of tiles.slice(0, Math.max(0, tiles.length - MAX_TILES))) pictures.delete(name);
  }

  return {
    get: (name) => pictures.get(name),
    load(names) {
      for (const name of names) {
        const picture = pictures.get(name);
        if (picture === undefined) wanted.add(name);
        else if (isTile(name)) {
          // To the end of the list, so it's the last to be forgotten.
          pictures.delete(name);
          pictures.set(name, picture);
        }
      }
      schedule(GATHER_MS);
    },
    subscribe(listener) {
      listeners.add(listener);
      schedule(GATHER_MS);
      return () => listeners.delete(listener);
    },
  };
}
