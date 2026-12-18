"use client";

import Link from "next/link";
import { streak, totals } from "@/lib/progress-core";
import { useProgress, useProgressData } from "@/lib/progress";
import { useNow } from "@/lib/useNow";

export interface MapLevel {
  id: string;
  title: string;
  teaches: string;
  boss?: boolean;
  /** Short code on the map stop. Defaults to the id. */
  badge?: string;
  /** How text names the level, like "Level 3". Defaults to the id. */
  label?: string;
  /** Story mode only: which chapter the level opens or belongs to. */
  chapter?: number;
}

export interface MapChapter {
  number: number;
  name: string;
  tagline: string;
}

export interface MapWorld {
  number: number;
  name: string;
  tagline: string;
  levels: MapLevel[];
  coming: string[];
  /** The small heading above the name, like "World 2". */
  kicker?: string;
  chapters?: MapChapter[];
}

const cleared = (progress: ReturnType<typeof useProgress>, id: string) => (progress[id]?.stars ?? 0) > 0;

/** The first level this browser hasn't cleared. */
export function NextUp({ levels }: { levels: MapLevel[] }) {
  const progress = useProgress();
  const done = levels.filter((level) => cleared(progress, level.id)).length;
  const next = levels.find((level) => !cleared(progress, level.id));
  const target = next ?? levels[0];
  if (!target) return null;

  return (
    <Link href={`/play/${target.id}`} className="block rounded-xl border border-emerald-400/50 bg-emerald-400/10 p-4 active:bg-emerald-400/20">
      <p className="font-mono text-xs uppercase tracking-widest text-emerald-300">
        {next ? (done === 0 ? "Start here" : "Continue") : "All clear. Go for three stars"}
      </p>
      <p className="mt-1 text-lg font-medium">
        {target.label ?? target.id} · {target.title}
      </p>
      <p className="mt-1 text-sm text-gray-300">{target.teaches}</p>
    </Link>
  );
}

/** Streak and stars, linking to the progress page. Shows nothing until something is cleared. */
export function ProgressSummary({ ids }: { ids: string[] }) {
  const data = useProgressData();
  const now = useNow();
  const sum = totals(data, ids);
  if (data.runs.length === 0 && sum.finished === 0) return null;
  const days = now ? streak(data.runs, now) : null;

  return (
    <Link href="/progress" className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 active:bg-white/10">
      <span className="font-mono text-sm">
        {days && days.current > 0 && <span className="mr-3">🔥 {days.current}-day streak</span>}
        <span className="text-amber-300">★</span> {sum.stars}/{sum.maxStars}
      </span>
      <span className="text-sm text-emerald-400">Your progress →</span>
    </Link>
  );
}

/** Each world's levels as a path of stops, opening one at a time. */
export function WorldMap({ worlds, heading, note }: { worlds: MapWorld[]; heading?: string; note?: string }) {
  const progress = useProgress();
  const order = worlds.flatMap((world) => world.levels.map((level) => level.id));
  // The first level of every world is always open; the rest open once the one before is cleared.
  const firsts = new Set(worlds.map((world) => world.levels[0]?.id));
  const open = (id: string) => {
    const index = order.indexOf(id);
    return firsts.has(id) || (index > 0 && cleared(progress, order[index - 1]));
  };

  return (
    <div className="flex flex-col gap-4">
      {heading && (
        <header className="flex flex-col gap-1">
          <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">{heading}</h2>
          {note && <p className="text-sm text-gray-400">{note}</p>}
        </header>
      )}
      {worlds.map((world) => (
        <section key={world.number} className="rounded-xl border border-white/10 bg-white/5 p-4">
          <p className="font-mono text-xs uppercase tracking-widest text-amber-300">{world.kicker ?? `World ${world.number}`}</p>
          <h2 className="text-lg font-medium">{world.name}</h2>
          <p className="text-sm text-gray-400">{world.tagline}</p>

          {world.levels.length > 0 ? (
            <ol className="mt-3 flex flex-col">
              {world.levels.map((level, i) => {
                const stars = progress[level.id]?.stars ?? 0;
                const unlocked = open(level.id);
                const chapter =
                  level.chapter !== undefined && level.chapter !== world.levels[i - 1]?.chapter
                    ? world.chapters?.find((c) => c.number === level.chapter)
                    : undefined;
                const node = (
                  <span className="flex items-center gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 font-mono text-sm ${
                        stars > 0
                          ? "border-amber-300 bg-amber-300/15 text-amber-200"
                          : unlocked
                            ? "border-emerald-400 bg-emerald-400/15 text-emerald-200"
                            : "border-white/15 text-gray-500"
                      }`}
                    >
                      {unlocked ? (level.badge ?? level.id) : "🔒"}
                    </span>
                    <span className="flex flex-1 flex-col">
                      <span className={`text-base ${unlocked ? "" : "text-gray-500"}`}>
                        {level.title}
                        {level.boss && <span className="ml-2 rounded bg-red-400/20 px-1.5 py-0.5 font-mono text-[11px] text-red-200">BOSS</span>}
                      </span>
                      <span className="text-xs text-gray-400">{level.teaches}</span>
                    </span>
                    {progress[level.id]?.senior && (
                      <span className="font-mono text-[11px] text-sky-200" aria-label="Cleared in Senior mode">
                        🎓
                      </span>
                    )}
                    {stars > 0 && (
                      <span className="font-mono text-sm" aria-label={`${stars} of 3 stars`}>
                        <span className="text-amber-300">{"★".repeat(stars)}</span>
                        <span className="text-gray-700">{"★".repeat(3 - stars)}</span>
                      </span>
                    )}
                  </span>
                );
                return (
                  <li key={level.id} className="flex flex-col">
                    {chapter && (
                      <span className={`flex flex-col ${i > 0 ? "mt-3" : ""} mb-2`}>
                        <span className="font-mono text-[11px] uppercase tracking-widest text-emerald-300">
                          Chapter {chapter.number} · {chapter.name}
                        </span>
                        <span className="text-xs text-gray-400">{chapter.tagline}</span>
                      </span>
                    )}
                    {i > 0 && !chapter && <span aria-hidden="true" className="ml-5 h-3 w-px bg-white/20" />}
                    {unlocked ? (
                      <Link href={`/play/${level.id}`} className="rounded-lg active:bg-white/10">
                        {node}
                      </Link>
                    ) : (
                      node
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-2 text-sm text-gray-400">Coming soon: {world.coming.join(" · ")}</p>
          )}
        </section>
      ))}
    </div>
  );
}
