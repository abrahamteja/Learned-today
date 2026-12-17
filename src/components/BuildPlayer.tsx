"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { isUnlocked, levels as allLevels } from "@/content/worlds";
import { RUN_SECONDS, explainCause, scoreBuild, simulate, totalBuild, type RunResult, type Tick, type TierState } from "@/sim/engine";
import type { BuildLevel } from "@/sim/level";
import { PARTS, PART_KINDS, TIERS, TIER_LABEL, emptyBuild, type Build, type PartKind, type Tier } from "@/sim/parts";
import { saveResult, useProgress } from "@/lib/progress";

type Phase = "build" | "running" | "failed" | "question" | "done";

const TICK_MS = 140;
const n = (value: number) => Math.round(value).toLocaleString("en-US");

const stateStyle: Record<TierState, string> = {
  missing: "border-dashed border-white/15 text-gray-500",
  idle: "border-white/15",
  ok: "border-emerald-400/60 bg-emerald-400/5",
  hot: "border-amber-300/80 bg-amber-300/10",
  over: "border-red-400 bg-red-400/10 shake",
};

function tiersFor(level: BuildLevel): Tier[] {
  const used = new Set<Tier>(["app", "data"]);
  for (const kind of PART_KINDS) {
    if ((level.start[kind] ?? 0) > 0 || level.palette.includes(kind)) used.add(PARTS[kind].tier);
  }
  return TIERS.filter((tier) => used.has(tier));
}

function Stars({ count, label }: { count: number; label?: string }) {
  return (
    <span aria-label={label ?? `${count} of 3 stars`} className="font-mono text-2xl">
      <span className="text-amber-300">{"★".repeat(count)}</span>
      <span className="text-gray-700">{"★".repeat(3 - count)}</span>
    </span>
  );
}

export function BuildPlayer({ level, next }: { level: BuildLevel; next?: { id: string; title: string } }) {
  const progress = useProgress();
  const [bought, setBought] = useState<Build>(emptyBuild);
  const [phase, setPhase] = useState<Phase>("build");
  const [result, setResult] = useState<RunResult | null>(null);
  const [second, setSecond] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const unlocked = isUnlocked(level.id, (id) => (progress[id]?.stars ?? 0) > 0);
  const index = allLevels.findIndex((l) => l.id === level.id);
  const previous = index > 0 ? allLevels[index - 1] : undefined;

  const built = totalBuild(level, bought);
  const cost = PART_KINDS.reduce((sum, kind) => sum + bought[kind] * PARTS[kind].cost, 0);
  const overBudget = cost > level.goal.budget;
  const tick: Tick | undefined = result && phase !== "build" ? result.ticks[Math.min(second, RUN_SECONDS - 1)] : undefined;

  // Play the run one simulated second at a time.
  useEffect(() => {
    if (phase !== "running" || !result) return;
    if (second >= RUN_SECONDS - 1 || (result.failedAt !== undefined && second >= result.failedAt + 2)) {
      const timer = setTimeout(() => setPhase(result.passed ? "question" : "failed"), 500);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => setSecond((s) => s + 1), TICK_MS);
    return () => clearTimeout(timer);
  }, [phase, result, second]);

  useEffect(() => {
    if (phase === "failed" || phase === "question" || phase === "done") {
      panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }
  }, [phase]);

  function add(kind: PartKind) {
    setBought((b) => ({ ...b, [kind]: b[kind] + 1 }));
  }

  function remove(kind: PartKind) {
    setBought((b) => ({ ...b, [kind]: Math.max(0, b[kind] - 1) }));
  }

  function run() {
    setResult(simulate(level, bought));
    setSecond(0);
    setAnswer(null);
    setPhase("running");
    topRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function choose(option: number) {
    if (!result || answer !== null) return;
    setAnswer(option);
    saveResult(level.id, scoreBuild(result, Boolean(level.question.options[option].correct)));
    setPhase("done");
  }

  function rebuild() {
    setPhase("build");
    setSecond(0);
    setResult(null);
  }

  if (!unlocked && previous) {
    return (
      <div className="flex flex-col gap-4">
        <Link href="/" className="text-sm text-emerald-400">
          ← World map
        </Link>
        <h1 className="text-2xl font-semibold">Level {level.id} is locked</h1>
        <p className="text-gray-300">Clear level {previous.id} first.</p>
        <Link href={`/play/${previous.id}`} className="rounded-xl bg-emerald-500 p-3 text-center font-medium text-gray-950">
          Play {previous.id}: {previous.title}
        </Link>
      </div>
    );
  }

  const tiers = tiersFor(level);
  const running = phase === "running";
  const showLive = phase !== "build" && tick;
  const right = answer !== null && Boolean(level.question.options[answer].correct);
  const score = result && phase === "done" ? scoreBuild(result, right) : null;

  return (
    <div className="flex flex-col gap-4" ref={topRef}>
      <header className="flex flex-col gap-1">
        <Link href="/" className="text-sm text-emerald-400">
          ← World map
        </Link>
        <p className="font-mono text-xs uppercase tracking-widest text-amber-300">
          {level.boss ? `World ${level.world} · boss` : `World ${level.id}`}
        </p>
        <h1 className="text-2xl font-semibold">{level.title}</h1>
        <p className="text-base text-gray-200">{level.brief}</p>
      </header>

      <section aria-label="Goal" className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-white/5 p-2">
          <p className="font-mono text-[11px] uppercase text-gray-400">Traffic</p>
          <p className="font-mono text-sm">{showLive ? `${n(tick.served)}/${n(tick.rps)}` : `${n(level.traffic.rps)}/s`}</p>
        </div>
        <div className={`rounded-lg p-2 ${showLive && tick.p95 > level.goal.p95Ms ? "bg-red-400/15" : "bg-white/5"}`}>
          <p className="font-mono text-[11px] uppercase text-gray-400">Speed goal</p>
          <p className="font-mono text-sm">{showLive ? `${tick.p95} ms` : `< ${level.goal.p95Ms} ms`}</p>
        </div>
        <div className={`rounded-lg p-2 ${overBudget ? "bg-amber-300/15" : "bg-white/5"}`}>
          <p className="font-mono text-[11px] uppercase text-gray-400">Budget</p>
          <p className="font-mono text-sm" data-testid="spent">
            ${cost} / ${level.goal.budget}
          </p>
        </div>
      </section>

      {showLive && (
        <div className="flex items-center justify-between font-mono text-xs text-gray-400">
          <span data-testid="clock">0:{String(tick.second).padStart(2, "0")}</span>
          <div className="mx-3 h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${((tick.second + 1) / RUN_SECONDS) * 100}%` }} />
          </div>
          <span>{tick.errorRate > 0.01 ? `${Math.round(tick.errorRate * 100)}% errors` : "no errors"}</span>
        </div>
      )}

      {showLive && tick.event && (
        <p key={tick.second} role="status" className="pop rounded-xl border border-amber-300/60 bg-amber-300/10 p-3 text-center font-medium text-amber-200">
          {tick.event}
        </p>
      )}

      <section aria-label="Your system" className="flex flex-col items-stretch">
        <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-center">
          <span className="text-sm text-gray-300">Users</span>
        </div>
        {tiers.map((tier) => {
          const kinds = PART_KINDS.filter((kind) => PARTS[kind].tier === tier);
          const state: TierState = showLive ? tick.state[tier] : kinds.some((k) => built[k] > 0) || tier === "data" ? "idle" : "missing";
          const load = showLive ? tick.load[tier] : 0;
          return (
            <div key={tier} className="flex flex-col items-stretch">
              <div className="relative mx-auto h-6 w-px bg-white/20" aria-hidden="true">
                {running && state !== "missing" && (
                  <>
                    <span className="flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full bg-emerald-300" />
                    <span className="flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full bg-emerald-300 [animation-delay:0.3s]" />
                  </>
                )}
              </div>
              <div className={`rounded-xl border p-3 transition-colors ${stateStyle[state]}`} data-testid={`tier-${tier}`} data-state={state}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-xs uppercase tracking-widest text-gray-400">{TIER_LABEL[tier]}</span>
                  {showLive && (tier === "app" || tier === "data") && (
                    <span className={`font-mono text-xs ${load > 1 ? "text-red-300" : load > 0.8 ? "text-amber-200" : "text-gray-400"}`}>
                      {Number.isFinite(load) ? `${Math.round(load * 100)}% busy` : "unreachable"}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {tier === "data" && <span className="rounded-lg bg-white/10 px-2 py-1 text-sm">Primary database</span>}
                  {kinds.flatMap((kind) => {
                    const fixed = level.start[kind] ?? 0;
                    const dead = showLive ? built[kind] - tick.alive[kind] : 0;
                    return Array.from({ length: built[kind] }, (_, i) => {
                      const isDead = i >= built[kind] - dead;
                      const removable = phase === "build" && i >= fixed;
                      return (
                        <span
                          key={`${kind}-${i}`}
                          className={`pop flex items-center gap-1 rounded-lg px-2 py-1 text-sm ${isDead ? "bg-red-400/20 text-red-200 line-through" : "bg-white/10"}`}
                        >
                          {PARTS[kind].name}
                          {removable && (
                            <button
                              type="button"
                              onClick={() => remove(kind)}
                              aria-label={`Remove ${PARTS[kind].name}`}
                              className="ml-1 rounded px-1 text-gray-400 active:bg-white/20"
                            >
                              ×
                            </button>
                          )}
                        </span>
                      );
                    });
                  })}
                  {state === "missing" && <span className="text-sm">Empty</span>}
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {phase === "build" && (
        <section aria-label="Parts" className="flex flex-col gap-2">
          <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">Add parts</h2>
          <div className="grid grid-cols-2 gap-2">
            {level.palette.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => add(kind)}
                className="flex flex-col rounded-xl border border-white/15 bg-white/5 p-3 text-left active:bg-white/15"
              >
                <span className="flex justify-between gap-2">
                  <span className="font-medium">{PARTS[kind].name}</span>
                  <span className="font-mono text-sm text-amber-200">${PARTS[kind].cost}</span>
                </span>
                <span className="mt-1 text-xs text-gray-400">{PARTS[kind].blurb}</span>
              </button>
            ))}
          </div>
          {overBudget && <p className="text-sm text-amber-200">Over budget. You can still win, but you&apos;ll lose a star.</p>}
          <button type="button" onClick={run} className="mt-2 rounded-xl bg-emerald-500 p-4 text-lg font-semibold text-gray-950 active:bg-emerald-400">
            Run traffic ▶
          </button>
        </section>
      )}

      <div ref={panelRef}>
        {phase === "failed" && result?.cause && (
          <section className="flex flex-col gap-3 rounded-xl border border-red-400/60 bg-red-400/10 p-4">
            <p className="text-xl font-semibold text-red-200">System down at 0:{String(result.failedAt ?? 0).padStart(2, "0")}</p>
            <p className="text-gray-100">{explainCause(result.cause)}</p>
            <button type="button" onClick={rebuild} className="rounded-xl bg-white p-3 font-semibold text-gray-950 active:bg-gray-200">
              Fix your build
            </button>
          </section>
        )}

        {phase === "question" && (
          <section className="flex flex-col gap-3 rounded-xl border border-emerald-400/60 bg-emerald-400/5 p-4">
            <p className="text-xl font-semibold text-emerald-200">It held!</p>
            <p className="text-sm text-gray-300">
              {result?.underBudget ? `On budget at $${result.cost}.` : `It cost $${result?.cost}, over the $${level.goal.budget} budget.`} One more
              star: the interviewer has a question.
            </p>
            <p className="text-lg font-medium">{level.question.prompt}</p>
            {level.question.options.map((option, i) => (
              <button
                key={option.text}
                type="button"
                onClick={() => choose(i)}
                className="rounded-xl border border-white/15 bg-white/5 p-3 text-left active:bg-white/15"
              >
                {option.text}
              </button>
            ))}
          </section>
        )}

        {phase === "done" && score && answer !== null && (
          <section className="flex flex-col gap-3 rounded-xl border border-white/15 bg-white/5 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xl font-semibold">Level clear</p>
              <Stars count={score.stars} />
            </div>
            <p className={right ? "text-emerald-200" : "text-amber-200"}>
              {right ? "Right. " : `Not quite: the answer is "${level.question.options.find((o) => o.correct)?.text}". `}
              {right ? level.question.options[answer].why : level.question.options.find((o) => o.correct)?.why}
            </p>
            <p className="text-sm text-gray-300">
              <span className="font-mono text-xs uppercase tracking-widest text-gray-400">Remember </span>
              {level.takeaway}
            </p>
            {next ? (
              <Link href={`/play/${next.id}`} className="rounded-xl bg-emerald-500 p-3 text-center font-semibold text-gray-950">
                Next: {next.id} {next.title}
              </Link>
            ) : (
              <Link href="/" className="rounded-xl bg-emerald-500 p-3 text-center font-semibold text-gray-950">
                World cleared! Back to the map
              </Link>
            )}
            <button type="button" onClick={rebuild} className="rounded-xl border border-white/15 p-3 font-medium active:bg-white/10">
              Play again
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
