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
    <Link href={`/play/${target.id}`} className="flex items-center justify-between gap-3 px-4 py-3 active:bg-white/10">
      <span className="flex min-w-0 flex-col">
        <span className="text-[13px] font-medium text-emerald-300">{next ? (done === 0 ? "Play" : "Continue") : "All clear. Go for three stars"}</span>
        <span className="text-[17px] font-semibold text-gray-50">
          {target.label ?? target.id} · {target.title}
        </span>
        <span className="truncate text-[13px] text-gray-400">{target.teaches}</span>
      </span>
      <span aria-hidden="true" className="text-xl text-gray-500">
        ›
      </span>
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
    <Link href="/progress" className="flex items-center justify-between rounded-2xl bg-white/[0.06] px-4 py-3 active:bg-white/10">
      <span className="font-mono text-sm">
        {days && days.current > 0 && <span className="mr-3">🔥 {days.current}-day streak</span>}
        <span className="text-amber-300">★</span> {sum.stars}/{sum.maxStars}
      </span>
      <span className="text-sm text-emerald-400">Your progress →</span>
    </Link>
  );
}

/** Each world's levels as a list, opening one at a time. Story chapters and practice worlds fold away, so the page stays short. */
export function WorldMap({ worlds, heading, note }: { worlds: MapWorld[]; heading?: string; note?: string }) {
  const progress = useProgress();
  const order = worlds.flatMap((world) => world.levels.map((level) => level.id));
  // The first level of every world is always open; the rest open once the one before is cleared.
  const firsts = new Set(worlds.map((world) => world.levels[0]?.id));
  const open = (id: string) => {
    const index = order.indexOf(id);
    return firsts.has(id) || (index > 0 && cleared(progress, order[index - 1]));
  };

  function row(level: MapLevel) {
    const stars = progress[level.id]?.stars ?? 0;
    const unlocked = open(level.id);
    const node = (
      <span className="flex items-center gap-3 px-4 py-3">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-[13px] ${
            stars > 0 ? "bg-amber-300/20 text-amber-200" : unlocked ? "bg-emerald-400/20 text-emerald-200" : "bg-white/5 text-gray-500"
          }`}
        >
          {unlocked ? (level.badge ?? level.id) : "🔒"}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`text-[15px] ${unlocked ? "text-gray-50" : "text-gray-500"}`}>
            {level.title}
            {level.boss && <span className="ml-2 rounded bg-red-400/20 px-1.5 py-0.5 text-[11px] font-semibold text-red-200">BOSS</span>}
          </span>
          <span className="truncate text-[13px] text-gray-400">{level.teaches}</span>
        </span>
        {progress[level.id]?.senior && (
          <span className="text-[11px] text-sky-200" aria-label="Cleared in Senior mode">
            🎓
          </span>
        )}
        {stars > 0 && (
          <span className="font-mono text-sm" aria-label={`${stars} of 3 stars`}>
            <span className="text-amber-300">{"★".repeat(stars)}</span>
            <span className="text-gray-700">{"★".repeat(3 - stars)}</span>
          </span>
        )}
        {unlocked && (
          <span aria-hidden="true" className="text-gray-500">
            ›
          </span>
        )}
      </span>
    );
    return (
      <li key={level.id}>
        {unlocked ? (
          <Link href={`/play/${level.id}`} className="block active:bg-white/10">
            {node}
          </Link>
        ) : (
          node
        )}
      </li>
    );
  }

  const done = (levels: MapLevel[]) => levels.filter((level) => cleared(progress, level.id)).length;
  const list = "flex flex-col divide-y divide-white/10";
  const fold = "flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden";

  return (
    <div className="flex flex-col gap-3">
      {heading && (
        <header className="flex flex-col gap-1 px-1">
          <h2 className="text-xl font-semibold tracking-tight text-gray-50">{heading}</h2>
          {note && <p className="text-[13px] text-gray-400">{note}</p>}
        </header>
      )}
      {worlds.map((world) => {
        const chapters = world.chapters?.filter((c) => world.levels.some((level) => level.chapter === c.number)) ?? [];
        if (chapters.length > 0) {
          // Open the chapter you're in: the first with a level not cleared yet.
          const current = chapters.find((c) => world.levels.some((level) => level.chapter === c.number && !cleared(progress, level.id))) ?? chapters[0];
          return (
            <section key={world.number} className="flex flex-col gap-3">
              <header className="flex flex-col gap-1 px-1">
                <p className="text-[13px] font-medium text-amber-300">{world.kicker ?? `World ${world.number}`}</p>
                <h2 className="text-xl font-semibold tracking-tight text-gray-50">{world.name}</h2>
                <p className="text-[13px] text-gray-400">{world.tagline}</p>
              </header>
              <div className="flex flex-col divide-y divide-white/10 overflow-hidden rounded-2xl bg-white/[0.06]">
                {chapters.map((chapter) => {
                  const levels = world.levels.filter((level) => level.chapter === chapter.number);
                  return (
                    <details key={chapter.number} open={chapter.number === current.number}>
                      <summary className={fold}>
                        <span className="flex min-w-0 flex-col">
                          <span className="text-[15px] font-medium text-gray-50">
                            Chapter {chapter.number} · {chapter.name}
                          </span>
                          <span className="text-[13px] text-gray-400">{chapter.tagline}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[13px] text-gray-500">
                          {done(levels)}/{levels.length}
                        </span>
                      </summary>
                      <ol className={`${list} border-t border-white/10`}>{levels.map(row)}</ol>
                    </details>
                  );
                })}
              </div>
            </section>
          );
        }
        return (
          <details key={world.number} className="overflow-hidden rounded-2xl bg-white/[0.06]">
            <summary className={fold}>
              <span className="flex min-w-0 flex-col">
                <span className="text-[13px] font-medium text-amber-300">{world.kicker ?? `World ${world.number}`}</span>
                <span className="text-[17px] font-semibold text-gray-50">{world.name}</span>
                <span className="text-[13px] text-gray-400">{world.tagline}</span>
              </span>
              <span className="shrink-0 font-mono text-[13px] text-gray-500">
                {world.levels.length > 0 ? `${done(world.levels)}/${world.levels.length}` : "Soon"}
              </span>
            </summary>
            {world.levels.length > 0 ? (
              <ol className={`${list} border-t border-white/10`}>{world.levels.map(row)}</ol>
            ) : (
              <p className="px-4 pb-4 text-[13px] text-gray-400">Coming soon: {world.coming.join(" · ")}</p>
            )}
          </details>
        );
      })}
    </div>
  );
}
