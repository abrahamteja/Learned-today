"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { isUnlocked, levels as allLevels } from "@/content/worlds";
import {
  RUN_SECONDS,
  explainCause,
  scoreInterview,
  simulate,
  totalBuild,
  type BuildScore,
  type DeepDiveResult,
  type RunResult,
  type Tick,
  type TierState,
} from "@/sim/engine";
import type { BuildLevel } from "@/sim/level";
import { PARTS, PART_KINDS, TIERS, TIER_LABEL, emptyBuild, type Build, type PartKind, type Tier } from "@/sim/parts";
import { saveResult, useProgress } from "@/lib/progress";

const STAGES = ["Clarify", "Estimate", "Design", "Deep dive", "Wrap-up"] as const;
type Stage = 0 | 1 | 2 | 3 | 4;
type RunPhase = "build" | "running" | "failed" | "held";

const TICK_MS = 140;
const n = (value: number) => Math.round(value).toLocaleString("en-US");

const stateStyle: Record<TierState, string> = {
  missing: "border-dashed border-white/15 text-gray-500",
  idle: "border-white/15",
  ok: "border-emerald-400/60 bg-emerald-400/5",
  hot: "border-amber-300/80 bg-amber-300/10",
  over: "border-red-400 bg-red-400/10 shake",
};

const card = "flex flex-col gap-3 rounded-xl border border-white/15 bg-white/5 p-4";
const primary = "rounded-xl bg-emerald-500 p-3 text-center font-semibold text-gray-950 active:bg-emerald-400 disabled:opacity-40";
const secondary = "rounded-xl border border-white/15 p-3 font-medium active:bg-white/10";
const choice = "rounded-xl border p-3 text-left";

function tiersFor(level: BuildLevel): Tier[] {
  const used = new Set<Tier>(["app", "data"]);
  for (const kind of PART_KINDS) {
    if ((level.start[kind] ?? 0) > 0 || level.palette.includes(kind)) used.add(PARTS[kind].tier);
  }
  return TIERS.filter((tier) => used.has(tier));
}

function Stars({ count }: { count: number }) {
  return (
    <span aria-label={`${count} of 3 stars`} className="font-mono text-2xl">
      <span className="text-amber-300">{"★".repeat(count)}</span>
      <span className="text-gray-700">{"★".repeat(3 - count)}</span>
    </span>
  );
}

function Stepper({ stage }: { stage: Stage }) {
  return (
    <ol aria-label="Interview stages" className="grid grid-cols-5 gap-1 text-center">
      {STAGES.map((name, i) => (
        <li key={name} aria-current={i === stage ? "step" : undefined} className="flex flex-col items-center gap-1">
          <span className={`h-1.5 w-full rounded-full ${i < stage ? "bg-emerald-400" : i === stage ? "bg-amber-300" : "bg-white/10"}`} />
          <span className={`text-[11px] ${i === stage ? "font-semibold text-amber-200" : "text-gray-400"}`}>{name}</span>
        </li>
      ))}
    </ol>
  );
}

function Requirements({ facts }: { facts: string[] }) {
  return (
    <details className="rounded-xl border border-white/15 bg-white/5 p-3">
      <summary className="cursor-pointer text-sm font-medium text-gray-200">Requirements</summary>
      <ul className="mt-2 flex flex-col gap-1 text-sm text-gray-300">
        {facts.map((fact) => (
          <li key={fact}>· {fact}</li>
        ))}
      </ul>
    </details>
  );
}

/** Plays a run one simulated second at a time and reports when it ends. */
function usePlayback(result: RunResult | null, onEnd: (result: RunResult) => void) {
  const [second, setSecond] = useState(0);
  const [playing, setPlaying] = useState(false);
  const endRef = useRef(onEnd);
  useEffect(() => {
    endRef.current = onEnd;
  });

  useEffect(() => {
    if (!playing || !result) return;
    if (second >= RUN_SECONDS - 1 || (result.failedAt !== undefined && second >= result.failedAt + 2)) {
      const timer = setTimeout(() => {
        setPlaying(false);
        endRef.current(result);
      }, 500);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => setSecond((s) => s + 1), TICK_MS);
    return () => clearTimeout(timer);
  }, [playing, result, second]);

  return {
    second,
    playing,
    start() {
      setSecond(0);
      setPlaying(true);
    },
  };
}

interface BoardProps {
  level: BuildLevel;
  bought: Build;
  editable: boolean;
  tick?: Tick;
  running: boolean;
  onAdd: (kind: PartKind) => void;
  onRemove: (kind: PartKind) => void;
}

function SystemBoard({ level, bought, editable, tick, running, onAdd, onRemove }: BoardProps) {
  const built = totalBuild(level, bought);
  const cost = PART_KINDS.reduce((sum, kind) => sum + bought[kind] * PARTS[kind].cost, 0);
  const overBudget = cost > level.goal.budget;
  const showLive = Boolean(tick) && !editable;
  const live = showLive ? tick : undefined;

  return (
    <>
      <section aria-label="Goal" className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-white/5 p-2">
          <p className="font-mono text-[11px] uppercase text-gray-400">Traffic</p>
          <p className="font-mono text-sm">{live ? `${n(live.served)}/${n(live.rps)}` : `${n(level.traffic.rps)}/s`}</p>
        </div>
        <div className={`rounded-lg p-2 ${live && live.p95 > level.goal.p95Ms ? "bg-red-400/15" : "bg-white/5"}`}>
          <p className="font-mono text-[11px] uppercase text-gray-400">Speed goal</p>
          <p className="font-mono text-sm">{live ? `${live.p95} ms` : `< ${level.goal.p95Ms} ms`}</p>
        </div>
        <div className={`rounded-lg p-2 ${overBudget ? "bg-amber-300/15" : "bg-white/5"}`}>
          <p className="font-mono text-[11px] uppercase text-gray-400">Budget</p>
          <p className="font-mono text-sm" data-testid="spent">
            ${cost} / ${level.goal.budget}
          </p>
        </div>
      </section>

      {live && (
        <div className="flex items-center justify-between font-mono text-xs text-gray-400">
          <span data-testid="clock">0:{String(live.second).padStart(2, "0")}</span>
          <div className="mx-3 h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${((live.second + 1) / RUN_SECONDS) * 100}%` }} />
          </div>
          <span>{live.errorRate > 0.01 ? `${Math.round(live.errorRate * 100)}% errors` : "no errors"}</span>
        </div>
      )}

      {live?.event && (
        <p key={live.second} role="status" className="pop rounded-xl border border-amber-300/60 bg-amber-300/10 p-3 text-center font-medium text-amber-200">
          {live.event}
        </p>
      )}

      <section aria-label="Your system" className="flex flex-col items-stretch">
        <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-center">
          <span className="text-sm text-gray-300">Users</span>
        </div>
        {tiersFor(level).map((tier) => {
          const kinds = PART_KINDS.filter((kind) => PARTS[kind].tier === tier);
          const state: TierState = live ? live.state[tier] : kinds.some((k) => built[k] > 0) || tier === "data" ? "idle" : "missing";
          const load = live ? live.load[tier] : 0;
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
                  {live && (tier === "app" || tier === "data") && (
                    <span className={`font-mono text-xs ${load > 1 ? "text-red-300" : load > 0.8 ? "text-amber-200" : "text-gray-400"}`}>
                      {Number.isFinite(load) ? `${Math.round(load * 100)}% busy` : "unreachable"}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {tier === "data" && <span className="rounded-lg bg-white/10 px-2 py-1 text-sm">Primary database</span>}
                  {kinds.flatMap((kind) => {
                    const fixed = level.start[kind] ?? 0;
                    const dead = live ? built[kind] - live.alive[kind] : 0;
                    return Array.from({ length: built[kind] }, (_, i) => {
                      const isDead = i >= built[kind] - dead;
                      const removable = editable && i >= fixed;
                      return (
                        <span
                          key={`${kind}-${i}`}
                          className={`pop flex items-center gap-1 rounded-lg px-2 py-1 text-sm ${isDead ? "bg-red-400/20 text-red-200 line-through" : "bg-white/10"}`}
                        >
                          {PARTS[kind].name}
                          {removable && (
                            <button
                              type="button"
                              onClick={() => onRemove(kind)}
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

      {editable && (
        <section aria-label="Parts" className="flex flex-col gap-2">
          <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">Add parts</h2>
          <div className="grid grid-cols-2 gap-2">
            {level.palette.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => onAdd(kind)}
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
          {overBudget && <p className="text-sm text-amber-200">Over budget. You can still pass, but it costs you points.</p>}
        </section>
      )}
    </>
  );
}

export function BuildPlayer({ level, next }: { level: BuildLevel; next?: { id: string; title: string } }) {
  const progress = useProgress();
  const [stage, setStage] = useState<Stage>(0);

  // Clarify
  const [picked, setPicked] = useState<number[]>([]);
  const [asked, setAsked] = useState(false);
  // Estimate
  const [estimates, setEstimates] = useState<(number | null)[]>(() => level.estimates.map(() => null));
  // Design and deep dive share the board
  const [bought, setBought] = useState<Build>(emptyBuild);
  const [runPhase, setRunPhase] = useState<RunPhase>("build");
  const [result, setResult] = useState<RunResult | null>(null);
  const [tried, setTried] = useState<number[]>([]);
  const [broke, setBroke] = useState<number[]>([]);
  const [approach, setApproach] = useState<number | null>(null);
  const [deepDive, setDeepDive] = useState<DeepDiveResult | null>(null);
  // Wrap-up
  const [answer, setAnswer] = useState<number | null>(null);
  const [score, setScore] = useState<BuildScore | null>(null);

  const topRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const playback = usePlayback(result, (finished) => {
    setRunPhase(finished.passed ? "held" : "failed");
    if (stage === 3 && !finished.passed && approach !== null) setBroke((b) => (b.includes(approach) ? b : [...b, approach]));
  });
  const tick = result && runPhase !== "build" ? result.ticks[Math.min(playback.second, RUN_SECONDS - 1)] : undefined;

  useEffect(() => {
    if (runPhase === "failed" || runPhase === "held") panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [runPhase]);

  const unlocked = isUnlocked(level.id, (id) => (progress[id]?.stars ?? 0) > 0);
  const index = allLevels.findIndex((l) => l.id === level.id);
  const previous = index > 0 ? allLevels[index - 1] : undefined;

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

  const { clarify, deepDive: dive } = level;
  const usefulPicked = picked.filter((i) => clarify.questions[i].useful).length;
  const estimatesRight = estimates.filter((a, i) => a !== null && level.estimates[i].options[a].correct).length;
  const estimatesDone = estimates.every((a) => a !== null);

  function go(to: Stage) {
    setStage(to);
    setRunPhase("build");
    setResult(null);
    topRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function togglePick(i: number) {
    if (asked) return;
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < clarify.pick ? [...p, i] : p));
  }

  function runDesign() {
    setResult(simulate(level, bought));
    setRunPhase("running");
    playback.start();
    topRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function runDeepDive(option: number) {
    setApproach(option);
    setTried((t) => (t.includes(option) ? t : [...t, option]));
    setResult(simulate(level, bought, { mod: dive.options[option].mod, events: dive.events }));
    setRunPhase("running");
    playback.start();
    topRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  function finishDeepDive() {
    if (approach === null) return;
    const right = Boolean(dive.options[approach].correct);
    setDeepDive(right ? (tried.length === 1 ? "first" : "later") : "wrong");
    go(4);
  }

  function answerFollowUp(option: number) {
    if (answer !== null || !deepDive) return;
    setAnswer(option);
    const cost = PART_KINDS.reduce((sum, kind) => sum + bought[kind] * PARTS[kind].cost, 0);
    const final = scoreInterview({
      clarifyUseful: usefulPicked,
      clarifyPick: clarify.pick,
      estimatesRight,
      estimatesTotal: level.estimates.length,
      held: true,
      underBudget: cost <= level.goal.budget,
      deepDive,
      followUpRight: Boolean(level.question.options[option].correct),
    });
    setScore(final);
    saveResult(level.id, final);
  }

  function restart() {
    setPicked([]);
    setAsked(false);
    setEstimates(level.estimates.map(() => null));
    setBought(emptyBuild());
    setTried([]);
    setBroke([]);
    setApproach(null);
    setDeepDive(null);
    setAnswer(null);
    setScore(null);
    go(0);
  }

  const boardEditable = runPhase === "build";
  const board = (
    <SystemBoard
      level={level}
      bought={bought}
      editable={boardEditable}
      tick={tick}
      running={playback.playing}
      onAdd={(kind) => setBought((b) => ({ ...b, [kind]: b[kind] + 1 }))}
      onRemove={(kind) => setBought((b) => ({ ...b, [kind]: Math.max(0, b[kind] - 1) }))}
    />
  );
  const failedAt = `0:${String(result?.failedAt ?? 0).padStart(2, "0")}`;
  const correctFollowUp = level.question.options.find((o) => o.correct)!;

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
        <p className="rounded-xl border-l-4 border-amber-300 bg-white/5 p-3 text-base text-gray-100">
          <span className="block font-mono text-[11px] uppercase tracking-widest text-gray-400">Interviewer</span>
          {level.prompt}
        </p>
      </header>

      <Stepper stage={stage} />
      {stage > 0 && <Requirements facts={level.facts} />}

      {stage === 0 && (
        <section className={card} aria-label="Clarify">
          <p className="text-lg font-medium">Ask {clarify.pick} questions before you design anything.</p>
          <p className="text-sm text-gray-400">Good interviews start by pinning down scale and behavior. Pick the questions that matter most.</p>
          {clarify.questions.map((q, i) => {
            const on = picked.includes(i);
            const tone = !asked ? (on ? "border-amber-300 bg-amber-300/10" : "border-white/15 bg-white/5") : on ? (q.useful ? "border-emerald-400 bg-emerald-400/10" : "border-amber-300 bg-amber-300/10") : q.useful ? "border-emerald-400/40" : "border-white/10 opacity-60";
            return (
              <button key={q.text} type="button" aria-pressed={on} onClick={() => togglePick(i)} className={`${choice} ${tone}`}>
                <span className="block">{q.text}</span>
                {asked && on && (
                  <span className="mt-2 block text-sm text-gray-200">
                    <span className="font-medium">“{q.answer}”</span>
                    <span className={`mt-1 block ${q.useful ? "text-emerald-200" : "text-amber-200"}`}>
                      {q.useful ? "Good question. " : "Not the best use of a question. "}
                      {q.why}
                    </span>
                  </span>
                )}
                {asked && !on && q.useful && <span className="mt-1 block text-sm text-emerald-200">Worth asking: {q.why}</span>}
              </button>
            );
          })}
          {!asked ? (
            <button type="button" className={primary} disabled={picked.length !== clarify.pick} onClick={() => setAsked(true)}>
              {picked.length === clarify.pick ? "Ask the interviewer" : `Pick ${clarify.pick - picked.length} more`}
            </button>
          ) : (
            <>
              <p className="text-sm text-gray-300">
                {usefulPicked} of {clarify.pick} were the questions that matter. Here&apos;s what you&apos;re designing for:
              </p>
              <ul className="flex flex-col gap-1 rounded-lg bg-white/5 p-3 text-sm">
                {level.facts.map((fact) => (
                  <li key={fact}>· {fact}</li>
                ))}
              </ul>
              <button type="button" className={primary} onClick={() => go(1)}>
                Next: estimate
              </button>
            </>
          )}
        </section>
      )}

      {stage === 1 && (
        <section className={card} aria-label="Estimate">
          <p className="text-lg font-medium">Back of the envelope</p>
          <p className="text-sm text-gray-400">Round numbers are fine. A day has about 86,400 seconds; call it 100,000 for quick math.</p>
          {level.estimates.map((estimate, qi) => {
            const chosen = estimates[qi];
            return (
              <div key={estimate.prompt} className="flex flex-col gap-2">
                <p className="font-medium">{estimate.prompt}</p>
                <div className="grid grid-cols-2 gap-2">
                  {estimate.options.map((option, oi) => {
                    const tone =
                      chosen === null
                        ? "border-white/15 bg-white/5"
                        : option.correct
                          ? "border-emerald-400 bg-emerald-400/10"
                          : chosen === oi
                            ? "border-red-400 bg-red-400/10"
                            : "border-white/10 opacity-60";
                    return (
                      <button
                        key={option.text}
                        type="button"
                        disabled={chosen !== null}
                        onClick={() => setEstimates((all) => all.map((a, i) => (i === qi ? oi : a)))}
                        className={`${choice} ${tone}`}
                      >
                        {option.text}
                      </button>
                    );
                  })}
                </div>
                {chosen !== null && (
                  <p className={`text-sm ${estimate.options[chosen].correct ? "text-emerald-200" : "text-amber-200"}`}>
                    {estimate.options[chosen].correct ? "Right. " : "Not quite. "}
                    {estimate.math}
                  </p>
                )}
              </div>
            );
          })}
          {estimatesDone && (
            <button type="button" className={primary} onClick={() => go(2)}>
              Next: design it
            </button>
          )}
        </section>
      )}

      {stage === 2 && (
        <>
          <p className="text-gray-200">{level.brief} Build a system that holds this traffic under the speed goal and inside the budget.</p>
          {board}
          {runPhase === "build" && (
            <button type="button" onClick={runDesign} className={`${primary} p-4 text-lg`}>
              Run traffic ▶
            </button>
          )}
          <div ref={panelRef}>
            {runPhase === "failed" && result?.cause && (
              <section className="flex flex-col gap-3 rounded-xl border border-red-400/60 bg-red-400/10 p-4">
                <p className="text-xl font-semibold text-red-200">System down at {failedAt}</p>
                <p className="text-gray-100">{explainCause(result.cause)}</p>
                <button type="button" onClick={() => setRunPhase("build")} className="rounded-xl bg-white p-3 font-semibold text-gray-950 active:bg-gray-200">
                  Fix your build
                </button>
              </section>
            )}
            {runPhase === "held" && result && (
              <section className="flex flex-col gap-3 rounded-xl border border-emerald-400/60 bg-emerald-400/5 p-4">
                <p className="text-xl font-semibold text-emerald-200">It held!</p>
                <p className="text-sm text-gray-300">
                  {result.underBudget ? `On budget at $${result.cost}.` : `It cost $${result.cost}, over the $${level.goal.budget} budget.`} Now the
                  interviewer wants to go deeper.
                </p>
                <button type="button" className={primary} onClick={() => go(3)}>
                  Next: deep dive
                </button>
              </section>
            )}
          </div>
        </>
      )}

      {stage === 3 && (
        <>
          <section className={card} aria-label="Deep dive">
            <p className="rounded-lg border border-amber-300/60 bg-amber-300/10 p-3 text-amber-100">{dive.twist}</p>
            <p className="text-lg font-medium">{dive.question}</p>
            {dive.options.map((option, i) => {
              const failedHere = broke.includes(i) && !(approach === i && runPhase !== "build");
              const tone = approach === i && runPhase !== "build" ? "border-amber-300 bg-amber-300/10" : failedHere ? "border-red-400/50 opacity-70" : "border-white/15 bg-white/5";
              return (
                <button
                  key={option.text}
                  type="button"
                  disabled={runPhase === "running"}
                  onClick={() => runDeepDive(i)}
                  className={`${choice} ${tone}`}
                >
                  {option.text}
                  {failedHere && <span className="mt-1 block text-sm text-red-200">Tried: {option.why}</span>}
                </button>
              );
            })}
            <p className="text-xs text-gray-400">Pick one to run the twist against your system.</p>
          </section>
          {(runPhase !== "build" || tried.length > 0) && board}
          {runPhase === "build" && tried.length > 0 && (
            <p className="text-sm text-gray-400">Add parts if you need them, then pick an approach above to run it again.</p>
          )}
          <div ref={panelRef}>
            {runPhase === "failed" && result?.cause && approach !== null && (
              <section className="flex flex-col gap-3 rounded-xl border border-red-400/60 bg-red-400/10 p-4">
                <p className="text-xl font-semibold text-red-200">It broke at {failedAt}</p>
                <p className="text-gray-100">{explainCause(result.cause)}</p>
                <p className="text-sm text-gray-300">{dive.options[approach].why}</p>
                <button type="button" onClick={() => setRunPhase("build")} className="rounded-xl bg-white p-3 font-semibold text-gray-950 active:bg-gray-200">
                  Try again
                </button>
              </section>
            )}
            {runPhase === "held" && approach !== null && (
              <section className="flex flex-col gap-3 rounded-xl border border-emerald-400/60 bg-emerald-400/5 p-4">
                <p className="text-xl font-semibold text-emerald-200">{dive.options[approach].correct ? "It held, for the right reason." : "It held, but that's not the approach to defend."}</p>
                <p className="text-sm text-gray-200">{dive.options[approach].why}</p>
                {!dive.options[approach].correct && (
                  <p className="text-sm text-amber-200">Better: {dive.options.find((o) => o.correct)?.text}. {dive.options.find((o) => o.correct)?.why}</p>
                )}
                <button type="button" className={primary} onClick={finishDeepDive}>
                  Next: wrap-up
                </button>
              </section>
            )}
          </div>
        </>
      )}

      {stage === 4 && (
        <section className={card} aria-label="Wrap-up">
          <p className="text-lg font-medium">{level.question.prompt}</p>
          {level.question.options.map((option, i) => {
            const tone =
              answer === null
                ? "border-white/15 bg-white/5"
                : option.correct
                  ? "border-emerald-400 bg-emerald-400/10"
                  : answer === i
                    ? "border-red-400 bg-red-400/10"
                    : "border-white/10 opacity-60";
            return (
              <button key={option.text} type="button" disabled={answer !== null} onClick={() => answerFollowUp(i)} className={`${choice} ${tone}`}>
                {option.text}
              </button>
            );
          })}
          {answer !== null && score && (
            <>
              <p className={level.question.options[answer].correct ? "text-emerald-200" : "text-amber-200"}>
                {level.question.options[answer].correct ? "Right. " : `Not quite: the answer is "${correctFollowUp.text}". `}
                {correctFollowUp.why}
              </p>
              <div className="flex items-center justify-between border-t border-white/10 pt-3">
                <p className="text-xl font-semibold">Level clear</p>
                <Stars count={score.stars} />
              </div>
              <table className="w-full text-sm" aria-label="Scorecard">
                <tbody>
                  {score.stages.map((s) => (
                    <tr key={s.stage} className="border-b border-white/5">
                      <td className="py-1 text-gray-300">{s.stage}</td>
                      <td className={`py-1 text-right font-mono ${s.points === s.max ? "text-emerald-200" : "text-amber-200"}`}>
                        {s.points} / {s.max}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-1 font-semibold">Total</td>
                    <td className="py-1 text-right font-mono font-semibold" data-testid="total">
                      {score.total} / 100
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="text-sm text-gray-300">
                <span className="font-mono text-xs uppercase tracking-widest text-gray-400">Remember </span>
                {level.takeaway}
              </p>
              {next ? (
                <Link href={`/play/${next.id}`} className={primary}>
                  Next: {next.id} {next.title}
                </Link>
              ) : (
                <Link href="/" className={primary}>
                  World cleared! Back to the map
                </Link>
              )}
              <button type="button" onClick={restart} className={secondary}>
                Play again
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
