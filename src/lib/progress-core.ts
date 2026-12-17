import { z } from "zod";

// Pure progress logic: no window, no React, so it's easy to test and to move to a server later.

export interface LevelResult {
  best: number;
  stars: number;
  /** Cleared at least once in Senior mode. */
  senior?: boolean;
}

export interface Run {
  levelId: string;
  /** When the run finished, as an ISO timestamp. */
  at: string;
  total: number;
  stars: number;
  resolved: boolean;
  /** Played in Senior mode: tighter budget, no hints. */
  senior?: boolean;
}

export interface ProgressData {
  version: 2;
  best: Record<string, LevelResult>;
  /** Finished runs, newest first. */
  runs: Run[];
}

/** Keep the history small enough that localStorage and a copied backup stay tiny. */
export const MAX_RUNS = 200;

export const EMPTY_PROGRESS: ProgressData = { version: 2, best: {}, runs: [] };

const LevelResultSchema = z.object({
  best: z.number().int().min(0).max(100),
  stars: z.number().int().min(0).max(3),
  senior: z.boolean().optional(),
});

const RunSchema = z.object({
  levelId: z.string().min(1).max(100),
  at: z.iso.datetime({ offset: true }),
  total: z.number().int().min(0).max(100),
  stars: z.number().int().min(0).max(3),
  resolved: z.boolean(),
  senior: z.boolean().optional(),
});

const ProgressSchema = z.object({
  version: z.literal(2),
  best: z.record(z.string(), LevelResultSchema),
  runs: z.array(RunSchema).max(MAX_RUNS),
});

/** The first version kept only the best result per level, as a bare map. */
const LegacySchema = z.record(z.string(), LevelResultSchema);

/** Read stored progress, upgrading the first version. Anything unreadable counts as empty. */
export function parseProgress(raw: string | null): ProgressData {
  if (!raw) return EMPTY_PROGRESS;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return EMPTY_PROGRESS;
  }
  const current = ProgressSchema.safeParse(json);
  if (current.success) return current.data;
  const legacy = LegacySchema.safeParse(json);
  if (legacy.success) return { version: 2, best: legacy.data, runs: [] };
  return EMPTY_PROGRESS;
}

/** Add a finished run, keeping the best result for its level. */
export function recordRun(data: ProgressData, run: Run): ProgressData {
  const previous = data.best[run.levelId];
  const kept = previous && previous.best >= run.total ? previous : { best: run.total, stars: run.stars };
  const senior = Boolean(previous?.senior) || Boolean(run.senior && run.resolved);
  const best = { ...data.best, [run.levelId]: senior ? { ...kept, senior } : { best: kept.best, stars: kept.stars } };
  return { version: 2, best, runs: [run, ...data.runs].slice(0, MAX_RUNS) };
}

/** A local calendar day, like 2026-12-17, so a streak follows the player's own midnight. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function previousDay(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  return dayKey(new Date(year, month - 1, day - 1));
}

export interface Streak {
  /** Days in a row with a finished level, up to today. Yesterday still counts until today ends. */
  current: number;
  longest: number;
  playedToday: boolean;
}

export function streak(runs: Run[], now: Date): Streak {
  const days = new Set(runs.map((run) => dayKey(new Date(run.at))));
  const today = dayKey(now);

  let longest = 0;
  for (const day of days) {
    if (days.has(previousDay(day))) continue; // not the start of a run of days
    let length = 0;
    for (let d = day; days.has(d); d = nextDay(d)) length++;
    longest = Math.max(longest, length);
  }

  const playedToday = days.has(today);
  let current = 0;
  for (let d = playedToday ? today : previousDay(today); days.has(d); d = previousDay(d)) current++;
  return { current, longest, playedToday };
}

function nextDay(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  return dayKey(new Date(year, month - 1, day + 1));
}

export interface Totals {
  finished: number;
  stars: number;
  maxStars: number;
}

/** Totals over the levels that are playable now, so retired ids don't inflate them. */
export function totals(data: ProgressData, playableIds: string[]): Totals {
  const results = playableIds.map((id) => data.best[id]).filter((r): r is LevelResult => Boolean(r));
  return {
    finished: results.length,
    stars: results.reduce((sum, r) => sum + r.stars, 0),
    maxStars: playableIds.length * 3,
  };
}

/** Combine progress from two devices: the better result per level, and every run once. */
export function mergeProgress(a: ProgressData, b: ProgressData): ProgressData {
  const best: Record<string, LevelResult> = { ...a.best };
  for (const [id, result] of Object.entries(b.best)) {
    const senior = Boolean(best[id]?.senior || result.senior);
    if (!best[id] || best[id].best < result.best) best[id] = result;
    if (senior) best[id] = { ...best[id], senior };
  }
  const seen = new Set<string>();
  const runs = [...a.runs, ...b.runs]
    .filter((run) => {
      const key = `${run.levelId}@${run.at}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((x, y) => y.at.localeCompare(x.at))
    .slice(0, MAX_RUNS);
  return { version: 2, best, runs };
}

const CODE_PREFIX = "LT2:";

/** A backup code to paste on another device. Plain base64 of the JSON: not secret, just compact. */
export function exportCode(data: ProgressData): string {
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return CODE_PREFIX + btoa(binary);
}

/** Read a backup code, or null if it isn't one. */
export function importCode(code: string): ProgressData | null {
  const trimmed = code.trim();
  if (!trimmed.startsWith(CODE_PREFIX)) return null;
  try {
    const binary = atob(trimmed.slice(CODE_PREFIX.length));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const parsed = ProgressSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
