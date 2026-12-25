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

/** Cleanup must not produce an unhandled rejection while a page is changing. */
export function hideGameWindow(window: string | null, processId: number): void {
  if (!window) return;
  void gameWindowCall("hide_game_window", { window, processId }).catch(() => undefined);
}
