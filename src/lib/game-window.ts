import { invoke } from "@tauri-apps/api/core";

/**
 * Native window commands are serialized. In particular, leaving Actions hides
 * the old window before a newly mounted Actions page can embed the same one.
 */
let pending: Promise<unknown> = Promise.resolve();

export function gameWindowCall<T>(command: string, args: Record<string, unknown>): Promise<T> {
  const result = pending.then(() => invoke<T>(command, args));
  pending = result.catch(() => undefined);
  return result;
}

/**
 * Hides the embedded game while its page is not in front. The game stays inside
 * the hub, so the page coming back shows it again without embedding it anew.
 */
export function hideGameWindow(window: string | null, processId: number): void {
  if (!window) return;
  void gameWindowCall("hide_game_window", { window, processId }).catch(() => undefined);
}

/**
 * Takes the game back out of the hub and destroys the native panel it lived in.
 * `show` leaves the game visible as a normal window again (the Detach button).
 */
export function restoreGameWindow(
  window: string | null,
  processId: number,
  show = false,
): Promise<void> {
  if (!window) return Promise.resolve();
  return gameWindowCall<void>("restore_game_window", { window, processId, show }).catch(
    () => undefined,
  );
}
