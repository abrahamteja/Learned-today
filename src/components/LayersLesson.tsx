"use client";

import Link from "next/link";
import { useState } from "react";
import { LAYERS, LAYER_QUIZ, type Layer } from "@/content/layers";
import { markLayersDone } from "@/lib/layers";

// The seven layers, played: follow one request down your side, one layer at a time, watching each
// layer wrap the message; then watch the server peel the wrappers back off; then place six real
// things on the right layer. It's the foundation every board in the game sits on.

type Phase = "down" | "up" | "quiz" | "done";

const primary = "rounded-xl bg-emerald-400 p-3 text-center font-semibold text-gray-950 active:bg-emerald-300 disabled:opacity-40";
const secondary = "rounded-xl border border-white/15 p-3 text-center font-medium active:bg-white/10";

/** The message with every wrapper added so far, outermost last. */
function Packet({ layers }: { layers: Layer[] }) {
  return layers.reduce<React.ReactNode>(
    (inside, layer, i) => (
      <span
        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${i === layers.length - 1 ? "pop border-amber-300 bg-amber-300/10" : "border-white/20 bg-white/5"}`}
      >
        <span className="font-mono text-[11px] text-amber-100">{layer.wrap}</span>
        {inside}
      </span>
    ),
    null,
  );
}

export function LayersLesson() {
  const [phase, setPhase] = useState<Phase>("down");
  const [step, setStep] = useState(0);
  const [question, setQuestion] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => LAYER_QUIZ.map(() => null));
  const layer = LAYERS[step];
  const right = answers.filter((a, i) => a === LAYER_QUIZ[i].layer).length;

  function answer(n: number) {
    setAnswers((a) => a.map((v, i) => (i === question ? n : v)));
  }

  function finish() {
    markLayersDone();
    setPhase("done");
  }

  function again() {
    setPhase("down");
    setStep(0);
    setQuestion(0);
    setAnswers(LAYER_QUIZ.map(() => null));
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-1" aria-label="The seven layers">
        {LAYERS.map((l, i) => {
          const current = phase === "down" && i === step;
          const passed = phase !== "down" || i < step;
          return (
            <li
              key={l.number}
              aria-current={current ? "step" : undefined}
              className={`flex items-center justify-between rounded-lg border px-3 py-1 text-sm ${
                current ? "border-amber-300 bg-amber-300/10" : passed ? "border-emerald-400/40 bg-emerald-400/5" : "border-white/10"
              }`}
            >
              <span>
                <span className="font-mono text-xs text-gray-400">L{l.number} </span>
                {l.name}
              </span>
              {passed && <span className="font-mono text-[11px] text-emerald-200">{l.wrap}</span>}
            </li>
          );
        })}
      </ol>

      {phase === "down" && (
        <section className="flex flex-col gap-3 rounded-xl border border-white/15 bg-white/5 p-4" aria-label={`Layer ${layer.number}`}>
          <p className="font-mono text-xs uppercase tracking-widest text-amber-300">
            Going down · layer {layer.number} of 7
          </p>
          <h2 className="text-xl font-semibold">
            {layer.number}. {layer.name}
          </h2>
          <p className="text-gray-100">{layer.job}</p>
          <p className="text-sm text-gray-300">
            <span className="font-medium text-amber-200">Like: </span>
            {layer.like}
          </p>
          <ul className="flex flex-wrap gap-2" aria-label="Examples">
            {layer.examples.map((e) => (
              <li key={e} className="rounded-full bg-white/10 px-3 py-1 text-xs">
                {e}
              </li>
            ))}
          </ul>
          <p className="text-sm text-gray-300">
            <span className="font-medium text-emerald-200">In the game: </span>
            {layer.inGame}
          </p>
          <div className="flex flex-col gap-1">
            <p className="text-xs text-gray-400">Your request so far:</p>
            <div className="overflow-x-auto pb-1" data-testid="packet">
              <Packet layers={LAYERS.slice(0, step + 1)} />
            </div>
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <button type="button" className={`${secondary} flex-1`} onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            {step + 1 < LAYERS.length ? (
              <button type="button" className={`${primary} flex-1`} onClick={() => setStep(step + 1)}>
                Down to layer {LAYERS[step + 1].number} ↓
              </button>
            ) : (
              <button type="button" className={`${primary} flex-1`} onClick={() => setPhase("up")}>
                Send it to Rootcart ➜
              </button>
            )}
          </div>
        </section>
      )}

      {phase === "up" && (
        <section className="flex flex-col gap-3 rounded-xl border border-white/15 bg-white/5 p-4" aria-label="At the server">
          <p className="font-mono text-xs uppercase tracking-widest text-amber-300">Coming back up</p>
          <h2 className="text-xl font-semibold">At Rootcart&apos;s server, it runs backwards</h2>
          <p className="text-gray-100">
            The signal arrives, and each layer reads its own wrapper and takes it off, from the bottom up, until the app reads the request.
          </p>
          <ol className="flex flex-col gap-1 text-sm text-gray-200">
            {[...LAYERS].reverse().map((l) => (
              <li key={l.number}>
                <span className="font-mono text-xs text-gray-400">L{l.number} </span>
                {l.number === 7 ? `${l.name}: the app reads “${l.wrap}” and answers.` : `${l.name} removes “${l.wrap}”.`}
              </li>
            ))}
          </ol>
          <p className="text-sm text-gray-300">
            Every part you put on a board works at one of these layers. That&apos;s why an engineer says “L4 load balancer” or “layer 7 rule”.
          </p>
          <button type="button" className={primary} onClick={() => setPhase("quiz")}>
            Check what you know
          </button>
        </section>
      )}

      {phase === "quiz" && (
        <section className="flex flex-col gap-3 rounded-xl border border-white/15 bg-white/5 p-4" aria-label="Which layer?">
          <p className="font-mono text-xs uppercase tracking-widest text-amber-300">
            Which layer? · {question + 1} of {LAYER_QUIZ.length}
          </p>
          <p className="text-lg font-medium">{LAYER_QUIZ[question].thing}</p>
          <div className="grid grid-cols-2 gap-2">
            {LAYERS.map((l) => {
              const picked = answers[question];
              const tone =
                picked === null
                  ? "border-white/15 bg-white/5"
                  : l.number === LAYER_QUIZ[question].layer
                    ? "border-emerald-400 bg-emerald-400/10"
                    : picked === l.number
                      ? "border-red-400 bg-red-400/10"
                      : "border-white/10 opacity-60";
              return (
                <button
                  key={l.number}
                  type="button"
                  disabled={picked !== null}
                  onClick={() => answer(l.number)}
                  aria-label={`Layer ${l.number}, ${l.name}`}
                  className={`rounded-xl border p-2 text-left text-sm ${tone}`}
                >
                  <span className="font-mono text-xs text-gray-400">L{l.number} </span>
                  {l.name}
                </button>
              );
            })}
          </div>
          {answers[question] !== null && (
            <>
              <p className={answers[question] === LAYER_QUIZ[question].layer ? "text-emerald-200" : "text-amber-200"}>
                {answers[question] === LAYER_QUIZ[question].layer ? "Right. " : `It's layer ${LAYER_QUIZ[question].layer}. `}
                {LAYER_QUIZ[question].why}
              </p>
              {question + 1 < LAYER_QUIZ.length ? (
                <button type="button" className={primary} onClick={() => setQuestion(question + 1)}>
                  Next
                </button>
              ) : (
                <button type="button" className={primary} onClick={finish}>
                  Finish
                </button>
              )}
            </>
          )}
        </section>
      )}

      {phase === "done" && (
        <section className="flex flex-col gap-3 rounded-xl border border-emerald-400/60 bg-emerald-400/5 p-4" aria-label="Done">
          <p className="text-xl font-semibold text-emerald-200">✅ You placed {right} of {LAYER_QUIZ.length} on the right layer</p>
          <p className="text-gray-100">
            That&apos;s the foundation. In story mode you build Rootcart&apos;s system on top of it, from the edge where customers arrive down to the database.
          </p>
          <Link href="/play/story-1" className={primary}>
            Start story mode ▶
          </Link>
          <button type="button" className={secondary} onClick={again}>
            Go through it again
          </button>
        </section>
      )}
    </div>
  );
}
