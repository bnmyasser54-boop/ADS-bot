import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export type ThemePreference = "dark" | "light" | "system";
export type Theme = "dark" | "light";

// index.html reads the same key before first paint.
const STORAGE_KEY = "oasisbot-hub:theme";

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const listeners = new Set<() => void>();

let preference = readPreference();

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "system") return stored;
  } catch {
    // Fall through to the default.
  }
  return "dark";
}

function resolve(value: ThemePreference): Theme {
  if (value === "system") return systemDark.matches ? "dark" : "light";
  return value;
}

function apply() {
  document.documentElement.classList.toggle("dark", resolve(preference) === "dark");
  listeners.forEach((listener) => listener());
}

systemDark.addEventListener("change", () => {
  if (preference === "system") apply();
});
apply();

/**
 * Pass the point the user clicked to have the new theme spread out from there.
 */
export function setTheme(next: ThemePreference, origin?: { x: number; y: number }) {
  const changesLook = resolve(next) !== resolve(preference);

  const commit = () => {
    preference = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Keep the choice for this window only.
    }
    apply();
  };

  if (!origin || !changesLook || reducedMotion.matches || !document.startViewTransition) {
    commit();
    return;
  }

  const root = document.documentElement;
  root.style.setProperty("--reveal-x", `${origin.x}px`);
  root.style.setProperty("--reveal-y", `${origin.y}px`);
  document.startViewTransition(() => flushSync(commit));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const current = useSyncExternalStore(subscribe, () => preference);
  const theme = useSyncExternalStore(subscribe, () => resolve(preference));
  return { preference: current, theme };
}
