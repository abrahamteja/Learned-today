"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  actionEffect,
  answerDiagnosis,
  answerPrevention,
  isDebriefDone,
  readClue,
  scoreIncident,
  startIncident,
  takeAction,
  type IncidentState,
} from "@/engine/incident";
import type { Action, Choice, Effect, Level } from "@/engine/level";
import { saveResult } from "@/lib/progress";

const kindLabel = { metric: "Metric", log: "Log", config: "Config", trace: "Trace", note: "Note", shell: "Terminal" } as const;
const severityStyle = {
  low: "border-amber-400/40 text-amber-300",
  high: "border-orange-400/40 text-orange-300",
  critical: "border-red-400/50 text-red-300",
} as const;
const outcomeStyle = {
  fixes: { label: "Fixed it", box: "border-emerald-400/40 bg-emerald-400/5", text: "text-emerald-300" },
  helps: { label: "Bought time", box: "border-amber-400/40 bg-amber-400/5", text: "text-amber-300" },
  nothing: { label: "No effect", box: "border-white/15 bg-white/5", text: "text-gray-300" },
  harms: { label: "Made it worse", box: "border-red-400/40 bg-red-400/5", text: "text-red-300" },
} as const;

const sectionTitle = "text-sm font-medium uppercase tracking-widest text-gray-400";

export interface NextLevel {
  id: string;
  title: string;
}

export function IncidentPlayer({ level, next }: { level: Level; next?: NextLevel }) {
  const [state, setState] = useState<IncidentState>(() => startIncident(level));
  const [insights, setInsights] = useState<string[]>([]);
  const over = state.status !== "active";
  const lastAction = level.actions.find((a) => a.id === state.actionsTaken.at(-1));
  const actionCount = state.actionsTaken.length;
  const resultRef = useRef<HTMLDivElement>(null);
  const debriefRef = useRef<HTMLDivElement>(null);

  // On a phone the result of a tap would otherwise land off-screen, so bring it into view.
  useEffect(() => {
    if (!over && actionCount === 0) return;
    const target = over ? debriefRef.current : resultRef.current;
    target?.scrollIntoView?.({ behavior: "smooth", block: over ? "start" : "nearest" });
  }, [actionCount, over]);

  const result = lastAction && (
    <ActionResult action={lastAction} effect={actionEffect(level, state, lastAction.id)} resolvedIt={state.status === "resolved"} />
  );

  function update(nextState: IncidentState) {
    if (isDebriefDone(nextState) && !isDebriefDone(state)) {
      saveResult(level.id, scoreIncident(level, nextState));
    }
    setState(nextState);
  }

  function retry() {
    setState(startIncident(level));
    setInsights([]);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link href={`/zones/${level.zone}`} className="text-sm text-emerald-400">
          ← Back
        </Link>
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2 py-0.5 font-mono text-xs uppercase ${severityStyle[level.alert.severity]}`}>
            {level.alert.severity}
          </span>
          <span className="font-mono text-xs text-gray-500">
            {level.title} · {level.tier}
          </span>
        </div>
        <h1 className="text-2xl font-semibold">{level.alert.title}</h1>
        <p className="text-sm text-gray-300">{level.alert.summary}</p>
        <p className="text-sm text-gray-500">{level.briefing}</p>
      </header>

      <div className="sticky top-[env(safe-area-inset-top)] z-10 -mx-4 bg-[#0b0f19]/95 px-4 py-2 backdrop-blur">
        <StatusBar state={state} />
      </div>

      {!over && state.events.length === 1 && (
        <p className="rounded-xl border border-dashed border-white/15 p-3 text-sm text-gray-400">
          Health drains every minute. Reading a clue or taking an action costs the minutes shown. Find the cause before you
          act: wrong moves waste time or make it worse. After each clue, tap <em>What does this tell me?</em> to see how an
          experienced engineer reads it.
        </p>
      )}

      {over ? (
        <div ref={debriefRef} className="flex scroll-mt-24 flex-col gap-4">
          {result}
          <Debrief level={level} state={state} onUpdate={update} onRetry={retry} next={next} />
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <h2 className={sectionTitle}>Investigate</h2>
            {level.clues.map((clue) => {
              const read = state.cluesRead.includes(clue.id);
              const explained = insights.includes(clue.id);
              return (
                <div key={clue.id} className="rounded-xl border border-white/10 bg-white/5">
                  <button
                    type="button"
                    onClick={() => update(readClue(level, state, clue.id))}
                    className="flex w-full items-center justify-between gap-3 p-4 text-left active:bg-white/10"
                    aria-expanded={read}
                  >
                    <span className="flex flex-col">
                      <span className="font-mono text-xs uppercase text-gray-500">{kindLabel[clue.kind]}</span>
                      <span className="text-base">{clue.title}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-gray-500">{read ? "read" : `${clue.minutes} min`}</span>
                  </button>
                  {read && (
                    <div className="border-t border-white/10">
                      <pre className="overflow-x-auto px-4 py-3 font-mono text-xs leading-relaxed text-gray-300">
                        {clue.command && <span className="text-emerald-300">$ {clue.command}{"\n"}</span>}
                        {clue.lines.join("\n")}
                      </pre>
                      {explained ? (
                        <p className="mx-3 mb-3 rounded-lg bg-sky-400/10 p-3 text-sm text-sky-100">{clue.insight}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setInsights((open) => [...open, clue.id])}
                          className="mx-3 mb-3 rounded-lg border border-sky-400/30 px-3 py-2 text-sm text-sky-300 active:bg-sky-400/10"
                        >
                          What does this tell me?
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          <section className="flex flex-col gap-2">
            <h2 className={sectionTitle}>Act</h2>
            {result && (
              <div ref={resultRef} className="scroll-mt-24">
                {result}
              </div>
            )}
            {level.actions.map((action) => {
              const taken = state.actionsTaken.includes(action.id);
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={taken}
                  onClick={() => update(takeAction(level, state, action.id))}
                  className="flex items-center justify-between gap-3 rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-4 text-left active:bg-emerald-400/15 disabled:border-white/10 disabled:bg-transparent disabled:text-gray-500"
                >
                  <span className="text-base">{action.label}</span>
                  <span className="shrink-0 font-mono text-xs text-gray-500">{taken ? "done" : `${action.minutes} min`}</span>
                </button>
              );
            })}
          </section>
        </>
      )}

      <Timeline state={state} />
    </div>
  );
}

function ActionResult({ action, effect, resolvedIt }: { action: Action; effect: Effect; resolvedIt: boolean }) {
  const style = outcomeStyle[resolvedIt ? "fixes" : effect.outcome];
  return (
    <div className={`rounded-xl border p-3 text-sm ${style.box}`} aria-live="polite">
      <p className={`font-mono text-xs uppercase tracking-widest ${style.text}`}>{style.label}</p>
      <p className="mt-1">
        <span className="font-medium">{action.label}.</span> {effect.feedback}
      </p>
      <p className="mt-2 text-gray-400">
        <span className="font-medium text-gray-300">Why: </span>
        {effect.why}
      </p>
    </div>
  );
}

function StatusBar({ state }: { state: IncidentState }) {
  const tone = state.health > 50 ? "bg-emerald-400" : state.health > 20 ? "bg-amber-400" : "bg-red-400";
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/10 p-3">
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex justify-between font-mono text-xs text-gray-400">
          <span>System health</span>
          <span>{state.health}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={state.health} aria-valuemin={0} aria-valuemax={100} aria-label="System health">
          <div className={`h-full ${tone} transition-all`} style={{ width: `${state.health}%` }} />
        </div>
      </div>
      <div className="flex flex-col items-end font-mono">
        <span className="text-xs text-gray-400">Elapsed</span>
        <span className="text-sm" data-testid="elapsed">{state.minutes} min</span>
      </div>
    </div>
  );
}

interface DebriefProps {
  level: Level;
  state: IncidentState;
  onUpdate: (state: IncidentState) => void;
  onRetry: () => void;
  next?: NextLevel;
}

function Debrief({ level, state, onUpdate, onRetry, next }: DebriefProps) {
  const resolved = state.status === "resolved";
  const done = isDebriefDone(state);

  return (
    <section className="flex flex-col gap-4">
      <div className={`rounded-xl border p-4 ${resolved ? "border-emerald-400/40 bg-emerald-400/5" : "border-red-400/40 bg-red-400/5"}`}>
        <p className="font-mono text-xs uppercase tracking-widest text-gray-400">
          {resolved ? `Stable after ${state.minutes} min` : "System down"}
        </p>
        <p className="mt-1 text-base">
          {resolved
            ? "The bleeding has stopped. Now the part that matters: work out what actually happened."
            : "You ran out of time. Work out what happened anyway: that's how on-call engineers get better."}
        </p>
      </div>

      <ChoiceQuestion
        step="1 of 2 · Root cause"
        question={level.diagnosis.question}
        options={level.diagnosis.options}
        pick={1}
        answered={state.diagnosis === null ? null : [state.diagnosis]}
        onSubmit={([choice]) => onUpdate(answerDiagnosis(level, state, choice))}
      />

      {state.diagnosis !== null && (
        <ChoiceQuestion
          step="2 of 2 · Prevention"
          question={level.prevention.question}
          options={level.prevention.options}
          pick={level.prevention.pick}
          answered={state.prevention}
          onSubmit={(choices) => onUpdate(answerPrevention(level, state, choices))}
        />
      )}

      {done && <Report level={level} state={state} onRetry={onRetry} next={next} />}
    </section>
  );
}

interface ChoiceQuestionProps {
  step: string;
  question: string;
  options: Choice[];
  pick: number;
  answered: string[] | null;
  onSubmit: (choices: string[]) => void;
}

function ChoiceQuestion({ step, question, options, pick, answered, onSubmit }: ChoiceQuestionProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const chosen = answered ?? selected;

  function toggle(id: string) {
    if (answered) return;
    if (pick === 1) return setSelected([id]);
    setSelected((current) =>
      current.includes(id) ? current.filter((c) => c !== id) : current.length < pick ? [...current, id] : current,
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 p-4">
      <p className="font-mono text-xs uppercase tracking-widest text-sky-300">{step}</p>
      <h2 className="text-lg font-medium">{question}</h2>
      {pick > 1 && !answered && <p className="text-sm text-gray-400">Choose {pick}.</p>}
      <ul className="flex flex-col gap-2">
        {options.map((option) => {
          const isChosen = chosen.includes(option.id);
          let box = isChosen ? "border-sky-400/60 bg-sky-400/10" : "border-white/10 bg-white/5";
          let mark = "";
          if (answered) {
            box = option.correct ? "border-emerald-400/50 bg-emerald-400/5" : isChosen ? "border-red-400/50 bg-red-400/5" : "border-white/10 opacity-80";
            mark = option.correct ? (isChosen ? "✓ Your pick, right" : "✓ Right answer") : isChosen ? "✗ Your pick" : "";
          }
          return (
            <li key={option.id}>
              <button
                type="button"
                onClick={() => toggle(option.id)}
                aria-pressed={isChosen}
                disabled={answered !== null}
                className={`w-full rounded-xl border p-3 text-left text-base disabled:cursor-default ${box}`}
              >
                {option.text}
                {answered && (
                  <>
                    {mark && (
                      <span className={`mt-2 block font-mono text-xs ${option.correct ? "text-emerald-300" : "text-red-300"}`}>{mark}</span>
                    )}
                    <span className="mt-1 block text-sm text-gray-400">{option.why}</span>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {!answered && (
        <button
          type="button"
          disabled={selected.length !== pick}
          onClick={() => onSubmit(selected)}
          className="mt-1 rounded-xl bg-sky-400 p-3 font-medium text-gray-950 active:bg-sky-300 disabled:bg-white/10 disabled:text-gray-500"
        >
          Check answer{pick > 1 ? "s" : ""}
        </button>
      )}
    </div>
  );
}

function Report({ level, state, onRetry, next }: { level: Level; state: IncidentState; onRetry: () => void; next?: NextLevel }) {
  const score = scoreIncident(level, state);
  const taken = state.actionsTaken.map((id) => ({ action: level.actions.find((a) => a.id === id)!, effect: actionEffect(level, state, id) }));
  // When the system went down, show the way out the player didn't reach.
  const solution = level.resolvedWhen[0] ?? level.actions.filter((a) => a.outcome === "fixes").map((a) => a.id);
  const missedFixes =
    state.status === "resolved"
      ? []
      : solution.filter((id) => !state.actionsTaken.includes(id)).map((id) => level.actions.find((a) => a.id === id)!);
  const parts = [
    ["Fixed", score.resolved, 30],
    ["Speed", score.speed, 20],
    ["Moves", score.precision, 10],
    ["Cause", score.diagnosis, 25],
    ["Prevent", score.prevention, 15],
  ] as const;

  return (
    <>
      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <p className="font-mono text-xs uppercase tracking-widest text-gray-400">Score</p>
        <p className="mt-1 text-3xl font-semibold">
          {score.total}
          <span className="text-base text-gray-400"> / 100</span>
        </p>
        <p className="mt-1 text-lg" aria-label={`${score.stars} of 3 stars`}>
          {"★".repeat(score.stars)}
          <span className="text-gray-600">{"★".repeat(3 - score.stars)}</span>
        </p>
        <dl className="mt-3 grid grid-cols-5 gap-2 font-mono text-[11px] text-gray-400">
          {parts.map(([name, points, max]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd className="text-base text-gray-200">
                {points}
                <span className="text-xs text-gray-500">/{max}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <h2 className={sectionTitle}>What broke</h2>
        <p className="mt-2 text-base">{level.rootCause.summary}</p>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <h2 className={sectionTitle}>Your moves</h2>
        <ul className="mt-2 flex flex-col gap-3">
          {taken.map(({ action, effect }) => (
            <li key={action.id} className="text-sm">
              <span className={`font-mono text-xs uppercase ${outcomeStyle[effect.outcome].text}`}>{outcomeStyle[effect.outcome].label}</span>
              <p className="text-base">{action.label}</p>
              <p className="text-gray-400">{effect.why}</p>
            </li>
          ))}
          {missedFixes.map((action) => (
            <li key={action.id} className="text-sm">
              <span className="font-mono text-xs uppercase text-emerald-300">
                {solution.length > 1 ? "A step you didn't reach" : "The fix you didn't reach"}
              </span>
              <p className="text-base">{action.label}</p>
              <p className="text-gray-400">{action.why}</p>
            </li>
          ))}
          {taken.length === 0 && missedFixes.length === 0 && <li className="text-sm text-gray-400">No actions taken.</li>}
        </ul>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <h2 className={sectionTitle}>Ideas to know</h2>
        <dl className="mt-2 flex flex-col gap-3">
          {level.concepts.map((concept) => (
            <div key={concept.term}>
              <dt className="text-base font-medium">{concept.term}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-gray-300">{concept.body}</dd>
            </div>
          ))}
        </dl>
      </div>

      {level.commands.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-4">
          <h2 className={sectionTitle}>Commands to know</h2>
          <dl className="mt-2 flex flex-col gap-3">
            {level.commands.map((command) => (
              <div key={command.command}>
                <dt className="overflow-x-auto whitespace-pre font-mono text-xs text-emerald-300">$ {command.command}</dt>
                <dd className="mt-1 text-sm text-gray-300">{command.does}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-4">
        <h2 className={sectionTitle}>Learned today</h2>
        <p className="mt-2 text-base">{level.lesson}</p>
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={onRetry} className="flex-1 rounded-xl border border-white/20 p-3 active:bg-white/10">
          Try again
        </button>
        <Link
          href={next ? `/play/${next.id}` : `/zones/${level.zone}`}
          className="flex-1 rounded-xl bg-emerald-500 p-3 text-center font-medium text-gray-950 active:bg-emerald-400"
        >
          {next ? `Next: ${next.title}` : "More incidents"}
        </Link>
      </div>
    </>
  );
}

function Timeline({ state }: { state: IncidentState }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className={sectionTitle}>Timeline</h2>
      <ol className="flex flex-col gap-1 font-mono text-xs text-gray-400">
        {state.events.map((event, index) => (
          <li key={index} className="flex gap-3">
            <span className="w-10 shrink-0 text-right text-gray-600">+{event.minute}m</span>
            <span className={event.kind === "down" ? "text-red-300" : event.kind === "resolved" ? "text-emerald-300" : ""}>
              {event.text}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
