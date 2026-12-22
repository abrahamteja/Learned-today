import { useMemo, useSyncExternalStore } from "react";
import type { Canvas } from "@/game/canvas";

// Story mode keeps your system between levels: the canvas you cleared a level with, and the cash
// you didn't spend. Both live in this browser, next to your progress.

const CANVAS_KEY = (levelId: string) => `learned-today:canvas:${levelId}`;
const SAVINGS_KEY = (levelId: string) => `learned-today:savings:${levelId}`;

function get(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function set(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private browsing or a full disk: the next level starts from the clean build instead.
  }
}

const isCounts = (value: unknown): value is Record<string, number> =>
  typeof value === "object" && value !== null && Object.values(value).every((n) => typeof n === "number" && Number.isFinite(n));
const isRows = (value: unknown): value is Record<string, string> =>
  typeof value === "object" && value !== null && Object.values(value).every((row) => typeof row === "string");

/** The canvas you cleared a level with, or null when there isn't a good one saved. */
export function loadCanvas(levelId: string): Canvas | null {
  const raw = get(CANVAS_KEY(levelId));
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<Canvas>;
    if (!isCounts(data.cells) || !isCounts(data.counts) || !isCounts(data.owned) || !isRows(data.rows)) return null;
    if (!Array.isArray(data.links) || !data.links.every((link) => typeof link === "string" && link.includes(">"))) return null;
    const kinds = isRows(data.kinds) ? { kinds: data.kinds } : {};
    return { cells: data.cells, counts: data.counts, owned: data.owned, links: data.links, rows: data.rows, ...kinds };
  } catch {
    return null;
  }
}

export function saveCanvas(levelId: string, canvas: Canvas) {
  set(CANVAS_KEY(levelId), JSON.stringify(canvas));
}

/** Cash left over when a level was cleared. */
export function loadSavings(levelId: string): number {
  const value = Number(get(SAVINGS_KEY(levelId)));
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function saveSavings(levelId: string, amount: number) {
  set(SAVINGS_KEY(levelId), String(Math.max(0, Math.floor(amount))));
}

const noop = () => () => {};

/** What the level before left you, read without a flash: its canvas and the cash you saved. */
export function useCarried(levelId: string | null): { canvas: Canvas | null; savings: number } {
  const raw = useSyncExternalStore(
    noop,
    () => (levelId ? `${get(CANVAS_KEY(levelId)) ?? ""}\n${get(SAVINGS_KEY(levelId)) ?? ""}` : ""),
    () => "",
  );
  return useMemo(() => (levelId && raw ? { canvas: loadCanvas(levelId), savings: loadSavings(levelId) } : { canvas: null, savings: 0 }), [levelId, raw]);
}
