import { invoke, isTauri } from "@tauri-apps/api/core";

/**
 * The island can live in its own small window over the desktop: always on top,
 * no frame, no taskbar button. The window loads the Hub page with `?island=1`.
 */
export async function setIslandWindow(
  open: boolean,
): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: "Not the desktop app." };
  try {
    await invoke("set_island_window", { open });
    return { ok: true };
  } catch (cause) {
    // The caller falls back to drawing the island inside the Hub.
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
  }
}

export async function moveIslandWindow(x: number, y: number): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke("move_island_window", { x, y });
  } catch {
    // The window stays where it is.
  }
}

/** The island window's last spot, kept in the Hub's own storage. */
const POSITION_KEY = "oasisbot-hub:island-window";

export function savedIslandWindowPosition(): { x: number; y: number } | null {
  try {
    const stored = JSON.parse(localStorage.getItem(POSITION_KEY) ?? "null") as { x?: unknown; y?: unknown } | null;
    if (stored && typeof stored.x === "number" && typeof stored.y === "number") {
      return { x: stored.x, y: stored.y };
    }
  } catch {
    // No saved spot; the window opens where it was last closed by the system.
  }
  return null;
}

export function saveIslandWindowPosition(x: number, y: number): void {
  try {
    localStorage.setItem(POSITION_KEY, JSON.stringify({ x: Math.round(x), y: Math.round(y) }));
  } catch {
    // Storage can be unavailable; the window still moves.
  }
}
