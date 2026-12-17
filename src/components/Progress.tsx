"use client";

import Link from "next/link";
import { streak, totals } from "@/lib/progress-core";
import { useProgress, useProgressData } from "@/lib/progress";
import { useNow } from "@/lib/useNow";

export interface PlayableLevel {
  id: string;
  title: string;
  teaches: string;
  tier: string;
  zoneName: string;
}

/** The first incident this browser hasn't finished yet. */
export function NextUp({ levels }: { levels: PlayableLevel[] }) {
  const progress = useProgress();
  const played = levels.filter((level) => progress[level.id]).length;
  const next = levels.find((level) => !progress[level.id]) ?? levels[0];
  if (!next) {
    return (
      <section className="rounded-xl border border-white/10 p-4">
        <p className="text-base">The pager is quiet for now.</p>
      </section>
    );
  }
  const allDone = played === levels.length;

  return (
    <Link href={`/play/${next.id}`} className="block rounded-xl border border-red-400/30 bg-red-400/5 p-4 active:bg-red-400/15">
      <p className="font-mono text-xs uppercase tracking-widest text-red-300">
        {allDone ? "Replay for a better score" : played === 0 ? "Your first incident" : "Next incident"}
      </p>
      <p className="mt-1 text-lg font-medium">{next.title}</p>
      <p className="mt-1 text-sm text-gray-300">
        {next.zoneName} · {next.tier} · {next.teaches}
      </p>
      <p className="mt-2 font-mono text-xs text-gray-500">
        {played} of {levels.length} incidents finished. Tap to take the pager.
      </p>
    </Link>
  );
}

/** Best score on this browser, or nothing if the level hasn't been finished. */
export function LevelBadge({ id }: { id: string }) {
  const result = useProgress()[id];
  if (!result) return null;
  return (
    <span className="font-mono text-xs text-gray-400" aria-label={`Best score ${result.best}, ${result.stars} of 3 stars`}>
      <span className="text-amber-300">{"★".repeat(result.stars)}</span>
      <span className="text-gray-600">{"★".repeat(3 - result.stars)}</span> {result.best}
    </span>
  );
}

/** How many of a zone's playable levels this browser has finished. */
export function ZoneCount({ ids, total }: { ids: string[]; total: number }) {
  const progress = useProgress();
  const done = ids.filter((id) => progress[id]).length;
  return (
    <span className="ml-3 shrink-0 text-right font-mono text-xs text-gray-500">
      {done > 0 ? `${done}/${ids.length} done` : `${ids.length}/${total} ready`}
    </span>
  );
}

/** Streak and stars, linking to the progress page. Shows nothing until something is finished. */
export function ProgressSummary({ ids }: { ids: string[] }) {
  const data = useProgressData();
  const now = useNow();
  const sum = totals(data, ids);
  if (data.runs.length === 0 && sum.finished === 0) return null;
  const days = now ? streak(data.runs, now) : null;

  return (
    <Link
      href="/progress"
      className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 active:bg-white/10"
    >
      <span className="font-mono text-sm">
        {days && days.current > 0 && <span className="mr-3">🔥 {days.current}-day streak</span>}
        <span className="text-amber-300">★</span> {sum.stars}/{sum.maxStars}
      </span>
      <span className="text-sm text-emerald-400">Your progress →</span>
    </Link>
  );
}
