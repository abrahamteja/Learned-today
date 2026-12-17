import { useSyncExternalStore } from "react";
import {
  EMPTY_PROGRESS,
  mergeProgress,
  parseProgress,
  recordRun,
  type LevelResult,
  type ProgressData,
} from "./progress-core";

export type { LevelResult, ProgressData, Run } from "./progress-core";

// Progress lives in this browser. A backup code moves it to another device.
// The key keeps its first name so nobody loses scores saved before run history existed.
const KEY = "learned-today:progress:v1";

export type Progress = Record<string, LevelResult>;

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: ProgressData = EMPTY_PROGRESS;

function read(): ProgressData {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY_PROGRESS;
  }
  // useSyncExternalStore needs the same object back while nothing has changed.
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  cached = parseProgress(raw);
  return cached;
}

function write(data: ProgressData) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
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

/** Record a finished run: it joins the history, and the level keeps its best score. */
export function saveResult(
  levelId: string,
  result: { total: number; stars: number; resolved: number },
  now: Date = new Date(),
  senior = false,
) {
  write(
    recordRun(read(), {
      levelId,
      at: now.toISOString(),
      total: result.total,
      stars: result.stars,
      resolved: result.resolved > 0,
      ...(senior ? { senior: true } : {}),
    }),
  );
}

/** Add progress from another device's backup code to this one. */
export function restoreProgress(incoming: ProgressData) {
  write(mergeProgress(read(), incoming));
}

/** Everything this browser has saved. Empty on the server and during hydration. */
export function useProgressData(): ProgressData {
  return useSyncExternalStore(subscribe, read, () => EMPTY_PROGRESS);
}

/** Best result per level. Empty on the server and during hydration. */
export function useProgress(): Progress {
  return useProgressData().best;
}
