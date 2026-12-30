import { invoke, isTauri } from "@tauri-apps/api/core";

/**
 * The assistant's notes live in a small always-on-top window of their own, so
 * they stay visible over the embedded game window too.
 */
export async function setNotesWindow(open: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: "Not the desktop app." };
  try {
    await invoke("set_notes_window", { open });
    return { ok: true };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
  }
}

export async function resizeNotesWindow(width: number, height: number): Promise<void> {
  if (!isTauri()) return;
  try {
    await invoke("resize_notes_window", { width, height });
  } catch {
    // The notes window is not there; nothing to size.
  }
}
