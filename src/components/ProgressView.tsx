"use client";

import Link from "next/link";
import { useState } from "react";
import { exportCode, importCode, streak, totals } from "@/lib/progress-core";
import { restoreProgress, useProgressData } from "@/lib/progress";
import { useNow } from "@/lib/useNow";

export interface ProgressLevel {
  id: string;
  title: string;
  zoneName: string;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col rounded-xl border border-white/10 bg-white/5 p-3">
      <span className="font-mono text-xs uppercase tracking-widest text-gray-400">{label}</span>
      <span className="mt-1 text-2xl font-semibold">{value}</span>
      {note && <span className="text-xs text-gray-400">{note}</span>}
    </div>
  );
}

const when = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function ProgressView({ levels }: { levels: ProgressLevel[] }) {
  const data = useProgressData();
  const now = useNow();
  const ids = levels.map((level) => level.id);
  const sum = totals(data, ids);
  const days = now ? streak(data.runs, now) : null;
  const titles = new Map(levels.map((level) => [level.id, level]));
  const recent = data.runs.filter((run) => titles.has(run.levelId)).slice(0, 10);

  return (
    <div className="flex flex-col gap-6">
      <section className="grid grid-cols-2 gap-3" aria-label="Totals">
        <Stat
          label="Streak"
          value={days ? `${days.current} ${days.current === 1 ? "day" : "days"}` : "–"}
          note={days ? (days.playedToday ? "You learned something today" : days.current > 0 ? "Play today to keep it" : `Longest: ${days.longest}`) : undefined}
        />
        <Stat label="Stars" value={`${sum.stars} / ${sum.maxStars}`} />
        <Stat label="Finished" value={`${sum.finished} / ${ids.length}`} note="levels" />
        <Stat label="Runs" value={String(data.runs.length)} note={days ? `Longest streak: ${days.longest}` : undefined} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">Recent levels</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-gray-400">
            Nothing yet.{" "}
            <Link href="/" className="text-emerald-400">
              Play the first level
            </Link>{" "}
            to start.
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {recent.map((run) => {
              const level = titles.get(run.levelId)!;
              return (
                <li key={`${run.levelId}@${run.at}`}>
                  <Link
                    href={`/play/${run.levelId}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3 active:bg-white/10"
                  >
                    <span className="flex flex-col">
                      <span className="text-base">{level.title}</span>
                      <span className="text-xs text-gray-400">
                        {level.zoneName} · {when.format(new Date(run.at))} · {run.resolved ? "Resolved" : "System down"}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-sm" aria-label={`${run.total} points, ${run.stars} of 3 stars`}>
                      <span className="text-amber-300">{"★".repeat(run.stars)}</span>
                      <span className="text-gray-600">{"★".repeat(3 - run.stars)}</span> {run.total}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <Backup />
    </div>
  );
}

function Backup() {
  const data = useProgressData();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  async function copy() {
    const text = exportCode(data);
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Backup code copied. Paste it on your other device.");
    } catch {
      setCode(text);
      setMessage("Couldn't reach the clipboard, so the code is in the box. Copy it from there.");
    }
  }

  function restore() {
    const incoming = importCode(code);
    if (!incoming) {
      setMessage("That isn't a Learned Today backup code.");
      return;
    }
    restoreProgress(incoming);
    setCode("");
    setMessage(`Added ${incoming.runs.length} runs. Your best scores were kept.`);
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">Move to another device</h2>
      <p className="text-sm text-gray-400">
        Copy a backup code here and paste it there. Nothing is lost: each level keeps its better score.
      </p>
      <button
        type="button"
        onClick={copy}
        className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 p-3 text-left text-base active:bg-emerald-400/20"
      >
        Copy backup code
      </button>
      <label className="flex flex-col gap-1 text-sm text-gray-300">
        Paste a backup code
        <textarea
          value={code}
          onChange={(event) => setCode(event.target.value)}
          rows={3}
          className="rounded-xl border border-white/10 bg-black/30 p-2 font-mono text-xs text-gray-100"
        />
      </label>
      <button
        type="button"
        onClick={restore}
        disabled={code.trim() === ""}
        className="rounded-xl border border-white/10 p-3 text-left text-base disabled:opacity-50 active:bg-white/10"
      >
        Restore from code
      </button>
      {message && (
        <p role="status" className="text-sm text-gray-200">
          {message}
        </p>
      )}
    </section>
  );
}
