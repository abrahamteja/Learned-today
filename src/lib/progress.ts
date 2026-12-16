import { useSyncExternalStore } from "react";

// Best result per level, kept in this browser until sign-in and saved progress arrive.
const KEY = "learned-today:progress:v1";

export interface LevelResult {
  best: number;
  stars: number;
}

export type Progress = Record<string, LevelResult>;

const EMPTY: Progress = {};
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: Progress = EMPTY;

function read(): Progress {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  // useSyncExternalStore needs the same object back while nothing has changed.
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : EMPTY;
    cached = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Progress) : EMPTY;
  } catch {
    cached = EMPTY;
  }
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Record a finished run, keeping the best score for each level. */
export function saveResult(levelId: string, result: { total: number; stars: number }) {
  const current = read();
  const previous = current[levelId];
  if (previous && previous.best >= result.total) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...current, [levelId]: { best: result.total, stars: result.stars } }));
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
}

/** This browser's results. Empty on the server and during hydration. */
export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
