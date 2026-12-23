"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Term } from "@/content/glossary";
import { cluesFor, levelTerms, partTerms, slotTerms } from "@/content/hints";
import { storyLevels, storyTray } from "@/content/story";
import { STORY_WORLD, isUnlocked, levelName, levels as allLevels } from "@/content/worlds";
import type { GameLevel } from "@/game/level";
import {
  QUIZ_PASS,
  boardCost,
  budgetFor,
  chosenOption,
  emptySockets,
  goalsOf,
  kitFor,
  openSlots,
  runWave,
  scoreLevel,
  trayFor,
  type LevelScore,
} from "@/game/play";
import {
  CONNECTIONS,
  LINK_PARTS,
  SLOT_HOST,
  boughtOn,
  connectionOf,
  secure,
  canvasSpend,
  carryOver,
  emptyCanvas,
  homeRow,
  hostingBill,
  moveTo,
  putIn,
  rowLabel,
  setKind,
  worksIn,
  salesFor,
  unplace,
  wireBoard,
  type Canvas,
  type ConnectionId,
} from "@/game/canvas";
import { KIND_OF, kindOn, kindsOf } from "@/game/kinds";
import { storyKit } from "@/game/story-kit";
import { RUN_SECONDS, type Board, type Frame, type Run, type Slot, type TierState } from "@/game/types";
import { saveCanvas, saveSavings, useCarried } from "@/lib/canvas-store";
import { LayersCard } from "./LayersCard";
import { PartPicker, type PickerPart } from "./PartPicker";
import { StoryBoard, canCount } from "./StoryBoard";
import { saveResult, useProgress } from "@/lib/progress";
import { setSeniorMode, useSeniorMode } from "@/lib/senior";

type Phase = "intro" | "wave" | "quiz" | "done";
type RunPhase = "build" | "running" | "failed" | "held";

/** "Release" reads as "release" mid-sentence; "ID generator" keeps its capitals. */
const lowerFirst = (text: string) => text.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

const TICK_MS = 140;

const stateStyle: Record<TierState, string> = {
  missing: "border-transparent bg-white/[0.03]",
  idle: "border-transparent bg-white/[0.06]",
  ok: "border-emerald-400/50 bg-emerald-400/[0.06]",
  hot: "border-amber-300/70 bg-amber-300/10",
  over: "border-red-400 bg-red-400/10 shake",
};
const dotColor: Record<TierState, string> = {
  missing: "bg-gray-600",
  idle: "bg-emerald-300",
  ok: "bg-emerald-300",
  hot: "bg-amber-300",
  over: "bg-red-400",
};

const card = "flex flex-col gap-3 rounded-2xl bg-white/[0.06] p-4";
/** An inset group, like a settings list: one soft surface, rows split by hairlines. */
const group = "flex flex-col divide-y divide-white/10 overflow-hidden rounded-2xl bg-white/[0.06]";
const summary = "flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[15px] text-gray-100 [&::-webkit-details-marker]:hidden";
const primary =
  "rounded-2xl bg-emerald-400 px-4 py-3.5 text-center text-[17px] font-semibold text-gray-950 active:bg-emerald-300 disabled:opacity-40";
const secondary = "rounded-2xl bg-white/10 px-4 py-3 text-[15px] font-medium text-gray-100 active:bg-white/15";
const choice = "rounded-2xl border p-3 text-left";
const emptyBoard = (): Board => ({ bought: {}, choices: {} });

/**
 * A story level opens on an empty board: nothing is placed for you. Your own system from the last
 * level replaces it when you start, if this browser has it. Without it, rebuilding what the last
 * level needed isn't counted against your par.
 */
function startCanvas(level: GameLevel): Canvas | undefined {
  if (level.engine !== "story") return undefined;
  return { ...emptyCanvas(), credit: hostingBill(storyKit, level.start) };
}

const boardFor = (level: GameLevel, canvas = startCanvas(level)): Board => ({ ...emptyBoard(), ...(canvas ? { canvas } : {}) });

/** The engine's numbers by board row: the operations row shows what logs and alerts see. */
const boardMeters = (meters?: Record<string, string>) => (meters ? { ...meters, ops: meters.ops ?? meters.watch } : undefined);

const compact = (value: number) =>
  value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e4 ? `${Math.round(value / 1e3)}k` : Math.round(value).toLocaleString("en-US");

function Stars({ count }: { count: number }) {
  return (
    <span aria-label={`${count} of 3 stars`} className="font-mono text-2xl">
      <span className="text-amber-300">{"★".repeat(count)}</span>
      <span className="text-gray-700">{"★".repeat(3 - count)}</span>
    </span>
  );
}

/** The level as a track: each wave, then the quiz flag. */
function Track({ level, phase, wave }: { level: GameLevel; phase: Phase; wave: number }) {
  const steps = [...level.waves.map((_, i) => `Wave ${i + 1}`), "Quiz"];
  const at = phase === "intro" ? -1 : phase === "wave" ? wave : phase === "quiz" ? level.waves.length : steps.length;
  return (
    <ol aria-label="Level progress" className="flex gap-1 text-center">
      {steps.map((name, i) => (
        <li key={name} aria-current={i === at ? "step" : undefined} className="flex flex-1 flex-col items-center gap-1">
          <span className={`h-1.5 w-full rounded-full ${i < at ? "bg-emerald-400" : i === at ? "bg-amber-300" : "bg-white/10"}`} />
          <span className={`text-[11px] ${i === at ? "font-semibold text-amber-200" : "text-gray-400"}`}>
            {i === steps.length - 1 ? "🏁 " : ""}
            {name}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Plays a run one simulated second at a time and reports when it ends. */
function usePlayback(run: Run | null, onEnd: (run: Run) => void) {
  const [second, setSecond] = useState(0);
  const [playing, setPlaying] = useState(false);
  const endRef = useRef(onEnd);
  useEffect(() => {
    endRef.current = onEnd;
  });

  useEffect(() => {
    if (!playing || !run) return;
    if (second >= RUN_SECONDS - 1 || (run.failedAt !== undefined && second >= run.failedAt + 2)) {
      const timer = setTimeout(() => {
        setPlaying(false);
        endRef.current(run);
      }, 500);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => setSecond((s) => s + 1), TICK_MS);
    return () => clearTimeout(timer);
  }, [playing, run, second]);

  return {
    second,
    start() {
      setSecond(0);
      setPlaying(true);
    },
  };
}

interface BoardViewProps {
  level: GameLevel;
  board: Board;
  wave: number;
  editable: boolean;
  frame?: Frame;
  /** Numbers to show on each tier: this second's while running, or the last run's while you rebuild. */
  meters?: Record<string, string>;
  staleMeters?: boolean;
  running: boolean;
  picking: string | null;
  /** Where the last run broke, and why. */
  broke?: { row: string; text: string };
  onAdd: (tier: string) => void;
  onRemove: (part: string) => void;
  onPick: (slot: string) => void;
}

/** The first part of the request path that was over its limit when a run went down. */
function firstOver(kit: { tiers: { id: string; lane: string }[] }, run: Run): string | undefined {
  const frame = run.frames[Math.min(run.failedAt ?? RUN_SECONDS - 1, RUN_SECONDS - 1)];
  return kit.tiers.find((tier) => frame?.state[tier.id] === "over")?.id;
}

/** The system as tiers you can see: control tiers on top, then users and the request path, with traffic flowing down. */
function BoardView({ level, board, wave, editable, frame, meters, staleMeters, running, picking, broke, onAdd, onRemove, onPick }: BoardViewProps) {
  const kit = kitFor(level);
  const open = openSlots(level, wave);
  const offered = new Set([...trayFor(level, wave), ...Object.keys(level.start)]);
  const used = (tier: string) =>
    Object.values(kit.parts).some((part) => part.tier === tier && offered.has(part.id)) ||
    level.slots.some((slot) => slot.tier === tier && open.includes(slot.id));
  const control = kit.tiers.filter((tier) => tier.lane === "control" && used(tier.id));
  const traffic = kit.tiers.filter((tier) => tier.lane === "traffic" && (used(tier.id) || tier.id === "data"));

  function tierView(tierId: string, label: string) {
    const parts = Object.values(kit.parts).filter((part) => part.tier === tierId);
    const sockets = level.slots.filter((slot) => slot.tier === tierId && open.includes(slot.id));
    const count = (id: string) => (level.start[id] ?? 0) + (board.bought[id] ?? 0);
    const placed = parts.some((part) => count(part.id) > 0) || sockets.some((s) => board.choices[s.id]) || tierId === "data";
    const broken = broke?.row === tierId && !running;
    const state: TierState = broken ? "over" : frame ? (frame.state[tierId] ?? "idle") : placed ? "idle" : "missing";
    const buyable = parts.some((part) => offered.has(part.id) && trayFor(level, wave).includes(part.id));
    return (
      <div className={`rounded-2xl border p-3 transition-colors ${stateStyle[state]}`} data-testid={`tier-${tierId}`} data-state={state}>
        <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-gray-300">{label}</p>
          {editable && buyable && (
            <button
              type="button"
              onClick={() => onAdd(tierId)}
              aria-label={`Add to ${label}`}
              className="-mr-1 rounded-lg px-2 py-1.5 text-[15px] font-medium text-emerald-300 active:bg-white/10"
            >
              ＋ Add
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {tierId === "data" && <span className="rounded-lg bg-white/10 px-2 py-1 text-sm">🗄️ Primary DB</span>}
          {parts.flatMap((part) => {
            const total = count(part.id);
            const fixed = level.start[part.id] ?? 0;
            const alive = frame ? (frame.alive[part.id] ?? total) : total;
            const shown = Math.max(total, alive);
            return Array.from({ length: shown }, (_, i) => {
              const dead = i >= alive;
              const extra = i >= total;
              const removable = editable && i >= fixed && i < total;
              return (
                <span
                  key={`${part.id}-${i}`}
                  className={`pop flex items-center gap-1 rounded-lg px-2 py-1 text-sm ${
                    dead ? "bg-red-400/20 text-red-200 line-through" : extra ? "bg-sky-300/15 text-sky-100" : "bg-white/10"
                  }`}
                >
                  <span aria-hidden="true">{dead ? "💥" : part.icon}</span>
                  {part.name}
                  {removable && (
                    <button
                      type="button"
                      onClick={() => onRemove(part.id)}
                      aria-label={`Remove ${part.name}`}
                      className="ml-1 rounded px-1 text-gray-400 active:bg-white/20"
                    >
                      ×
                    </button>
                  )}
                </span>
              );
            });
          })}
          {sockets.map((slot) => {
            const option = chosenOption(level, board, slot.id);
            return (
              <button
                key={slot.id}
                type="button"
                disabled={!editable}
                onClick={() => onPick(slot.id)}
                aria-label={`${slot.label} socket`}
                aria-expanded={picking === slot.id}
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-sm ${
                  option ? "border-sky-300/60 bg-sky-300/10" : "socket border-dashed border-amber-300 text-amber-200"
                }`}
              >
                <span aria-hidden="true">{option ? option.icon : "🔌"}</span>
                {option ? option.name : `${slot.label}: choose`}
              </button>
            );
          })}
          {!placed && sockets.length === 0 && <span className="text-sm text-gray-500">Empty</span>}
        </div>
        {broken && broke && (
          <p className="mt-2 rounded-lg bg-red-400/15 p-2 text-xs text-red-100" data-testid={`broke-${tierId}`}>
            💥 {broke.text}
          </p>
        )}
        {meters?.[tierId] && (
          <p data-testid={`meter-${tierId}`} className={`mt-2 font-mono text-[11px] ${staleMeters ? "text-gray-400" : "text-gray-100"}`}>
            {staleMeters ? "Last run: " : ""}
            {meters[tierId]}
          </p>
        )}
      </div>
    );
  }

  return (
    <section aria-label="Your system" className="flex flex-col items-stretch gap-2">
      {control.length > 0 && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 p-2 sm:grid-cols-3">
          {control.map((tier) => (
            <div key={tier.id}>{tierView(tier.id, tier.label)}</div>
          ))}
        </div>
      )}
      <div className="flex flex-col items-stretch">
        <div className="rounded-xl border border-white/15 bg-white/5 p-2 text-center text-sm text-gray-300">
          {kit.tiers.some((t) => t.id === "ingest") ? "📱 Apps sending events" : "👥 Users"}
        </div>
        {traffic.map((tier) => {
          const state = frame?.state[tier.id] ?? "idle";
          return (
            <div key={tier.id} className="flex flex-col items-stretch">
              <div className="relative mx-auto h-7 w-px bg-white/20" aria-hidden="true">
                {running && state !== "missing" && (
                  <>
                    <span className={`flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full ${dotColor[state]}`} />
                    <span className={`flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full ${dotColor[state]} [animation-delay:0.2s]`} />
                    <span className={`flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full ${dotColor[state]} [animation-delay:0.4s]`} />
                  </>
                )}
              </div>
              {tierView(tier.id, tier.label)}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TermSheet({ terms, onClose }: { terms: Term[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60 p-3" onClick={onClose}>
      <section
        role="dialog"
        aria-label="What is it?"
        onClick={(e) => e.stopPropagation()}
        className="pop flex max-h-[80vh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-2xl border border-white/15 bg-gray-900 p-4"
      >
        {terms.map((t) => (
          <article key={t.id} className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold text-gray-50">{t.term}</h2>
            <p className="text-sm text-gray-100">{t.what}</p>
            <p className="text-sm text-gray-300">
              <span className="font-medium text-amber-200">Like: </span>
              {t.like}
            </p>
            <p className="text-sm text-gray-300">
              <span className="font-medium text-emerald-200">When: </span>
              {t.when}
            </p>
          </article>
        ))}
        <button type="button" onClick={onClose} className="rounded-xl bg-white p-3 font-semibold text-gray-950 active:bg-gray-200">
          Got it
        </button>
      </section>
    </div>
  );
}

function SocketPicker({
  slot,
  board,
  left,
  tried,
  onChoose,
  onClose,
  onExplain,
}: {
  slot: Slot;
  board: Board;
  left: number;
  tried: string[];
  onChoose: (option: string | null) => void;
  onClose: () => void;
  onExplain: (terms: Term[]) => void;
}) {
  const current = slot.options.find((o) => o.id === board.choices[slot.id]);
  const terms = slotTerms(slot);
  return (
    <section aria-label={`${slot.label} choices`} className="pop flex flex-col gap-2 rounded-xl border border-sky-300/50 bg-sky-300/5 p-3">
      <p className="font-medium">{slot.question}</p>
      {terms.length > 0 && (
        <button type="button" onClick={() => onExplain(terms)} className="self-start text-sm text-sky-200 underline underline-offset-2">
          ⓘ What do these mean?
        </button>
      )}
      {slot.options.map((option) => {
        const affordable = option.cost - (current?.cost ?? 0) <= left;
        const selected = current?.id === option.id;
        return (
          <button
            key={option.id}
            type="button"
            disabled={!affordable && !selected}
            onClick={() => onChoose(option.id)}
            aria-label={`Choose ${option.name}`}
            aria-pressed={selected}
            className={`${choice} ${selected ? "border-sky-300 bg-sky-300/15" : "border-white/15 bg-white/5"} disabled:opacity-40`}
          >
            <span className="flex justify-between gap-2">
              <span className="font-medium">
                <span aria-hidden="true">{option.icon} </span>
                {option.name}
              </span>
              <span className="font-mono text-sm text-amber-200">{option.cost ? `$${option.cost}` : "free"}</span>
            </span>
            <span className="mt-1 block text-xs text-gray-400">{option.blurb}</span>
            {tried.includes(option.id) && <span className="mt-1 block text-xs text-red-200">Broke: {option.why}</span>}
          </button>
        );
      })}
      <div className="flex gap-2">
        {slot.optional && current && (
          <button type="button" onClick={() => onChoose(null)} className={`${secondary} flex-1 text-sm`}>
            Leave it empty
          </button>
        )}
        <button type="button" onClick={onClose} className={`${secondary} flex-1 text-sm`}>
          Done
        </button>
      </div>
    </section>
  );
}

const CONNECTION_NOTES: Record<string, string> = {
  customer:
    "How customers' browsers talk to your site. Plain HTTP sends passwords and card numbers as readable text across every Wi-Fi network and router on the way. HTTPS encrypts it with TLS.",
  services:
    "How your services call each other inside your network. Plain calls trust anyone who gets inside. mTLS encrypts every call and makes both sides prove who they are, usually through a service mesh.",
};

/** The security on one connection: plain, or encrypted, and what runs it. */
function ConnectionPanel({
  id,
  canvas,
  loose,
  left,
  removable,
  onSet,
  onKind,
  onExplain,
  onClose,
}: {
  id: string;
  canvas: Canvas;
  loose?: string;
  left: number;
  removable: (part: string) => boolean;
  onSet: (on: boolean) => void;
  onKind: (kind: string) => void;
  onExplain: (terms: Term[]) => void;
  onClose: () => void;
}) {
  const connection = CONNECTIONS.find((c) => c.id === id)!;
  const part = storyKit.parts[connection.part];
  const on = (canvas.counts[connection.part] ?? 0) > 0;
  const kinds = kindsOf(connection.part);
  const kind = kindOn(canvas.kinds, connection.part);
  const explain = partTerms(part);
  const owned = (canvas.owned[connection.part] ?? 0) > 0;
  return (
    <section aria-label={`${connection.label} settings`} className="pop flex flex-col gap-2 rounded-xl border border-sky-300/50 bg-sky-300/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">
          <span aria-hidden="true">{on ? "🔒" : "🔓"} </span>
          {connection.label}
        </p>
        <button type="button" onClick={onClose} aria-label="Close connection settings" className="rounded px-2 text-gray-400 active:bg-white/10">
          ×
        </button>
      </div>
      <p className="text-xs text-gray-300">{CONNECTION_NOTES[id]}</p>
      {on && loose && <p className="text-sm text-amber-200">⚠️ Not working: {loose}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={!on}
          disabled={on && !removable(connection.part)}
          onClick={() => onSet(false)}
          className={`${choice} ${!on ? "border-amber-300 bg-amber-300/10" : "border-white/15 bg-white/5"} disabled:opacity-40`}
        >
          <span className="block font-medium">🔓 {connection.off}</span>
          <span className="block text-xs text-gray-400">{on && owned ? `Saves $${part.cost} a month` : "Free, not encrypted"}</span>
        </button>
        <button
          type="button"
          aria-pressed={on}
          disabled={!on && part.cost > left}
          onClick={() => onSet(true)}
          className={`${choice} ${on ? "border-emerald-300 bg-emerald-300/10" : "border-white/15 bg-white/5"} disabled:opacity-40`}
        >
          <span className="block font-medium">🔒 {connection.on}</span>
          <span className="block text-xs text-gray-400">${part.cost}, encrypted</span>
        </button>
      </div>
      {on && kinds.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={`What runs the ${connection.on}`}>
          {kinds.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() => onKind(k.id)}
              aria-pressed={kind?.id === k.id}
              title={k.blurb}
              className={`rounded-full border px-3 py-1 text-xs ${kind?.id === k.id ? "border-sky-300 bg-sky-300/15 text-sky-50" : "border-white/15 bg-white/5 text-gray-200"}`}
            >
              {k.name}
            </button>
          ))}
        </div>
      )}
      {explain.length > 0 && (
        <button type="button" onClick={() => onExplain(explain)} className="self-start px-1 text-sm text-sky-200 underline underline-offset-2">
          ⓘ What is it?
        </button>
      )}
    </section>
  );
}

interface NodePanelProps {
  id: string;
  canvas: Canvas;
  loose?: string;
  left: number;
  /** True when every part is billed monthly, so taking off a part you already had stops its bill. */
  monthly: boolean;
  moving: boolean;
  slots: Slot[];
  board: Board;
  onMore: () => void;
  onLess: () => void;
  onMove: () => void;
  onKind: (kind: string) => void;
  onPick: (slot: string) => void;
  onExplain: (terms: Term[]) => void;
  onClose: () => void;
}

/** What you can do with the part you tapped: add or take away copies, move it, make its design decisions. */
function NodePanel({ id, canvas, loose, left, monthly, moving, slots, board, onMore, onLess, onMove, onKind, onPick, onExplain, onClose }: NodePanelProps) {
  const kit = storyKit;
  const part = kit.parts[id];
  const count = canvas.counts[id] ?? 0;
  const owned = canvas.owned[id] ?? 0;
  // A part bought this month comes off for a refund. One you already had can come off only when you pay for it monthly.
  const floor = monthly ? 0 : owned;
  const offLabel = count > owned ? `Take it off ($${part?.cost} back)` : `Take it off (saves $${part?.cost} a month)`;
  const explain = partTerms(part);
  const kinds = kindsOf(id);
  const kind = kindOn(canvas.kinds, id);
  const follows = KIND_OF[id];
  return (
    <section aria-label={`${part.name} details`} className="pop flex flex-col gap-2 rounded-xl border border-sky-300/50 bg-sky-300/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium">
          <span aria-hidden="true">{part.icon} </span>
          {part.name}
          {count > 1 ? ` ×${count}` : ""}
        </p>
        <button type="button" onClick={onClose} aria-label="Close details" className="rounded px-2 text-gray-400 active:bg-white/10">
          ×
        </button>
      </div>
      <p className="text-xs text-gray-300">{part.blurb}</p>
      <p className="text-xs text-sky-100">Sits in: {rowLabel(canvas.rows?.[id] ?? "")}</p>
      {loose && <p className="text-sm text-amber-200">⚠️ Not working: {loose}</p>}
      {kinds.length > 0 && (
        <div className="flex flex-col gap-1" role="group" aria-label={`What the ${part.name.toLowerCase()} runs`}>
          <p className="text-xs text-gray-400">Runs on:</p>
          <div className="flex flex-wrap gap-2">
            {kinds.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => onKind(k.id)}
                aria-pressed={kind?.id === k.id}
                title={k.blurb}
                className={`rounded-full border px-3 py-1 text-xs ${kind?.id === k.id ? "border-sky-300 bg-sky-300/15 text-sky-50" : "border-white/15 bg-white/5 text-gray-200"}`}
              >
                {k.name}
              </button>
            ))}
          </div>
          {kind && <p className="text-xs text-gray-300">{kind.blurb}</p>}
        </div>
      )}
      {follows && kind && <p className="text-xs text-gray-300">Runs {kind.name}, like your {storyKit.parts[follows].name.toLowerCase()}.</p>}
      {slots.map((slot) => {
        const option = board.choices[slot.id] ? slot.options.find((o) => o.id === board.choices[slot.id]) : undefined;
        return (
          <button key={slot.id} type="button" onClick={() => onPick(slot.id)} className={`${secondary} text-left text-sm`}>
            ⚙️ {slot.label}: {option ? option.name : "choose"}
          </button>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {canCount(id) && (
          <>
            <button type="button" onClick={onLess} disabled={count <= floor} aria-label={`One less ${part.name}`} className={`${secondary} px-4 disabled:opacity-40`}>
              −
            </button>
            <button type="button" onClick={onMore} disabled={part.cost > left} aria-label={`One more ${part.name}`} className={`${secondary} px-4 disabled:opacity-40`}>
              +
            </button>
          </>
        )}
        <button type="button" onClick={onMove} aria-pressed={moving} className={`${secondary} text-sm ${moving ? "border-sky-300" : ""}`}>
          {moving ? "Now tap a row" : "Move"}
        </button>
        {!canCount(id) && count > floor && (
          <button type="button" onClick={onLess} className={`${secondary} text-sm`}>
            {offLabel}
          </button>
        )}
        {explain.length > 0 && (
          <button type="button" onClick={() => onExplain(explain)} className="px-1 text-sm text-sky-200 underline underline-offset-2">
            ⓘ What is it?
          </button>
        )}
        </div>
    </section>
  );
}

export interface NextLevel {
  id: string;
  title: string;
  world: number;
  /** How text names it, like "Level 3". Defaults to the id. */
  label?: string;
}

export function GamePlayer({ level, next }: { level: GameLevel; next?: NextLevel }) {
  const progress = useProgress();
  const senior = useSeniorMode();
  const [phase, setPhase] = useState<Phase>("intro");
  const [wave, setWave] = useState(0);
  const [board, setBoard] = useState<Board>(() => boardFor(level));
  const [opening, setOpening] = useState<Canvas | undefined>(() => startCanvas(level));
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [runPhase, setRunPhase] = useState<RunPhase>("build");
  const [run, setRun] = useState<Run | null>(null);
  const [tries, setTries] = useState<number[]>(() => level.waves.map(() => 0));
  const [tried, setTried] = useState<Record<string, string[]>>({});
  const [question, setQuestion] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => level.quiz.map(() => null));
  const [firstRight, setFirstRight] = useState<number | null>(null);
  const [score, setScore] = useState<LevelScore | null>(null);
  const [sheet, setSheet] = useState<Term[] | null>(null);
  const [clues, setClues] = useState(0);
  const topRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const saved = useCarried(level.engine === "story" && level.number > 1 ? `story-${level.number - 1}` : null);
  const savings = saved.savings;
  const carried = saved.canvas !== null;
  const playback = usePlayback(run, (finished) => {
    setRunPhase(finished.passed ? "held" : "failed");
    if (!finished.passed) {
      // Mark the design choices in play this wave as tried-and-broken, so the picker can say why.
      for (const id of level.waves[wave].opens ?? []) {
        const option = board.choices[id];
        if (option) setTried((t) => ({ ...t, [id]: [...new Set([...(t[id] ?? []), option])] }));
      }
    }
  });
  const frame = run && runPhase !== "build" ? run.frames[Math.min(playback.second, RUN_SECONDS - 1)] : undefined;
  // While you rebuild after a failure, the board keeps the numbers from the second it went down.
  const lastFrame = run && runPhase === "build" ? run.frames[Math.min(run.failedAt ?? RUN_SECONDS - 1, RUN_SECONDS - 1)] : undefined;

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
        <h1 className="text-2xl font-semibold">{levelName(level)} is locked</h1>
        <p className="text-gray-300">Clear {levelName(previous)} first.</p>
        <Link href={`/play/${previous.id}`} className="rounded-xl bg-emerald-500 p-3 text-center font-medium text-gray-950">
          Play {levelName(previous)}: {previous.title}
        </Link>
      </div>
    );
  }

  const kit = kitFor(level);
  const story = level.engine === "story";
  const canvas = board.canvas;
  const wiring = canvas ? wireBoard(storyKit, canvas) : undefined;
  const loose = wiring ? Object.keys(wiring.loose) : [];
  const terms = levelTerms(level);
  const levelClues = cluesFor(level);
  const spent = boardCost(level, board, wave);
  // Story mode bills every part on the canvas each month and pays you the month's sales. Senior mode keeps a fixed budget.
  const monthly = story && !senior && canvas !== undefined;
  const sales = level.engine === "story" ? salesFor(storyKit, storyLevels, level.number - 1) : 0;
  const bill = canvas ? hostingBill(storyKit, canvas.counts) : 0;
  const running = canvas ? hostingBill(storyKit, (saved.canvas ?? opening ?? canvas).counts) : 0;
  const budget = monthly ? sales + savings - running : budgetFor(level, senior);
  const left = monthly ? sales + savings - bill - (spent - (canvas ? canvasSpend(storyKit, canvas) : 0)) : budget - spent;
  const missing = emptySockets(level, board, wave);
  const current = level.waves[wave];
  const editable = phase === "wave" && runPhase === "build";
  const pickingSlot = level.slots.find((slot) => slot.id === picking);
  const openHere = level.slots.filter((slot) => openSlots(level, wave).includes(slot.id));
  const settingsByPart: Record<string, Slot[]> = {};
  for (const slot of openHere) (settingsByPart[SLOT_HOST[slot.id]] ??= []).push(slot);
  // Senior mode opens every part from the first level: you know what a queue or object storage is for.
  const tray = story
    ? senior
      ? { parts: Object.keys(storyKit.parts), fresh: storyTray(level.number).fresh }
      : storyTray(level.number)
    : { parts: trayFor(level, wave), fresh: level.waves[wave]?.adds ?? [] };
  const kindOf = (part: string) => (story && canvas ? kindOn(canvas.kinds, part) : undefined);
  // Parts that do nothing where they sit, with why, on the row they sit in.
  const problems: Record<string, string[]> = {};
  if (canvas && wiring)
    for (const id of loose.filter((id) => !LINK_PARTS.includes(id)))
      (problems[canvas.rows?.[id] ?? homeRow(id)] ??= []).push(`${kit.parts[id].name}: ${wiring.loose[id]}`);
  // A part you bought this month always comes off. One you already had comes off only when you pay for it monthly.
  const removable = (id: string) => (canvas?.counts[id] ?? 0) > (monthly ? 0 : (canvas?.owned[id] ?? 0));
  const connections = CONNECTIONS.map((c) => {
    const on = (canvas?.counts[c.part] ?? 0) > 0;
    return {
      id: c.id,
      label: c.label,
      on,
      text: on ? c.on : c.off,
      ...(on && kindOf(c.part) ? { kind: kindOf(c.part)!.name } : {}),
      ...(on && wiring?.loose[c.part] ? { loose: wiring.loose[c.part] } : {}),
      shown: on || tray.parts.includes(c.part),
    };
  });
  // Where the last run broke, pinned on that part of the board. Senior mode shows only the numbers.
  const brokeRow = run && !run.passed && runPhase !== "running" && !senior ? (run.where ?? firstOver(kit, run)) : undefined;
  const broke = brokeRow && run?.cause ? { row: brokeRow, text: run.cause } : undefined;
  const failedAt = run?.failedAt !== undefined ? `0:${String(run.failedAt).padStart(2, "0")}` : "";
  const quizRight = answers.filter((a, i) => a !== null && level.quiz[i].options[a].correct).length;
  const quizDone = answers.every((a) => a !== null);
  const quizPassed = quizRight >= Math.ceil(level.quiz.length * QUIZ_PASS);

  function scrollTop() {
    topRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  /** Story mode picks up your own system from the level before, when this browser has it. */
  function begin() {
    if (saved.canvas) {
      const canvas = carryOver(saved.canvas);
      setOpening(canvas);
      setBoard(boardFor(level, canvas));
    }
    setPhase("wave");
  }

  function edit(change: (canvas: Canvas) => Canvas) {
    setBoard((b) => {
      if (!b.canvas) return b;
      const next = change(b.canvas);
      return { ...b, canvas: next, bought: boughtOn(next) };
    });
  }

  function tapRow(row: string) {
    if (moving && selected) {
      const part = selected;
      edit((c) => moveTo(c, part, row));
      setMoving(false);
    }
  }

  function tapPart(id: string) {
    setMoving(false);
    setLinking(null);
    setSelected((s) => (s === id ? null : id));
  }

  /** Take one copy of a part off the board. */
  function takeOff(id: string) {
    if ((canvas?.counts[id] ?? 0) <= 1) {
      setSelected((s) => (s === id ? null : s));
      setMoving(false);
    }
    edit((c) => unplace(c, id));
  }

  function tapConnection(id: string) {
    setMoving(false);
    setSelected(null);
    setLinking((l) => (l === id ? null : id));
  }

  /** Open the picker for one part of the board. */
  function openPicker(place: string) {
    setMoving(false);
    setSelected(null);
    setLinking(null);
    setPicking(null);
    setAdding(place);
  }

  /** Add a part from the picker to the place it was opened for. */
  function addPart(part: string, kind?: string) {
    if (!adding) return;
    const row = adding;
    if (canvas) edit((c) => putIn(c, part, row, kind));
    else add(part);
  }

  /** What the picker offers for one place: what works there first, then, in story mode, everything else. */
  function pickerParts(place: string): PickerPart[] {
    const ids = story ? tray.parts.filter((id) => !LINK_PARTS.includes(id)) : tray.parts.filter((id) => kit.parts[id]?.tier === place);
    return ids
      .filter((id, i) => ids.indexOf(id) === i && kit.parts[id])
      .map((id) => {
        const count = canvas ? (canvas.counts[id] ?? 0) : (level.start[id] ?? 0) + (board.bought[id] ?? 0);
        const at = canvas?.rows?.[id] ?? homeRow(id);
        return {
          id,
          fits: story ? worksIn(id).includes(place) : true,
          count,
          full: story && count > 0 && !canCount(id),
          fresh: tray.fresh.includes(id),
          ...(story && count > 0 && at !== place ? { elsewhere: rowLabel(at) } : {}),
        };
      })
      .sort((a, b) => Number(b.fits) - Number(a.fits));
  }

  function add(part: string) {
    setBoard((b) => ({ ...b, bought: { ...b.bought, [part]: (b.bought[part] ?? 0) + 1 } }));
  }

  function remove(part: string) {
    setBoard((b) => ({ ...b, bought: { ...b.bought, [part]: Math.max(0, (b.bought[part] ?? 0) - 1) } }));
  }

  function choose(slot: string, option: string | null) {
    setBoard((b) => {
      const choices = { ...b.choices };
      if (option) choices[slot] = option;
      else delete choices[slot];
      return { ...b, choices };
    });
    setPicking(null);
  }

  function startRun() {
    setPicking(null);
    setRun(runWave(level, board, wave));
    setTries((t) => t.map((count, i) => (i === wave ? count + 1 : count)));
    setRunPhase("running");
    playback.start();
  }

  function nextWave() {
    setRunPhase("build");
    setRun(null);
    if (wave + 1 < level.waves.length) {
      setWave(wave + 1);
    } else {
      setPhase("quiz");
      setQuestion(0);
    }
    scrollTop();
  }

  function answer(option: number) {
    setAnswers((a) => a.map((value, i) => (i === question ? option : value)));
  }

  function finishQuiz() {
    const right = firstRight ?? quizRight;
    if (firstRight === null) setFirstRight(quizRight);
    if (!quizPassed) {
      setAnswers(level.quiz.map(() => null));
      setQuestion(0);
      scrollTop();
      return;
    }
    const final = scoreLevel({
      waveTries: tries,
      quizRight: right,
      quizTotal: level.quiz.length,
      spent: boardCost(level, board, level.waves.length - 1),
      par: level.par,
    });
    setScore(final);
    saveResult(level.id, final, undefined, senior);
    if (board.canvas) {
      saveCanvas(level.id, carryOver(board.canvas));
      if (!senior) saveSavings(level.id, left);
    }
    setPhase("done");
    scrollTop();
  }

  function restart() {
    setPhase("intro");
    setWave(0);
    setBoard(boardFor(level, opening));
    setSelected(null);
    setAdding(null);
    setLinking(null);
    setMoving(false);
    setRun(null);
    setRunPhase("build");
    setTries(level.waves.map(() => 0));
    setTried({});
    setAnswers(level.quiz.map(() => null));
    setFirstRight(null);
    setQuestion(0);
    setScore(null);
    setClues(0);
    scrollTop();
  }

  const heldChoices = (level.waves[wave]?.opens ?? [])
    .map((id) => ({ slot: level.slots.find((s) => s.id === id), option: chosenOption(level, board, id) }))
    .filter((x) => x.slot && x.option);

  return (
    <div ref={topRef} className="flex scroll-mt-4 flex-col gap-4">
      {sheet && <TermSheet terms={sheet} onClose={() => setSheet(null)} />}
      <div className="flex items-center justify-between">
        <Link href="/" className="text-sm text-emerald-400">
          ← World map
        </Link>
        <span className="font-mono text-xs text-gray-400">
          {level.engine === "story" ? `Chapter ${level.chapter} · ` : ""}
          {levelName(level)}
          {level.boss ? " · Boss" : ""}
        </span>
      </div>
      <h1 className="text-2xl font-semibold">{level.title}</h1>
      <Track level={level} phase={phase} wave={wave} />

      {phase === "intro" && (
        <section className="flex flex-col gap-6" aria-label="The problem">
          {level.engine === "story" && level.number === 1 && <LayersCard compact />}
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-medium text-amber-300">{level.engine === "story" ? `Rootcart · ${level.users}` : "The interviewer says"}</p>
            <p className="text-xl font-semibold leading-snug tracking-tight text-gray-50">“{level.prompt}”</p>
            <p className="text-[15px] leading-relaxed text-gray-300">{level.brief}</p>
          </div>

          <ul className={group} aria-label="Requirements">
            {level.facts.map((fact) => (
              <li key={fact} className="px-4 py-3 text-[15px] text-gray-100">
                {fact}
              </li>
            ))}
          </ul>

          <div className="flex flex-col gap-3">
            {story && (
              <p className="text-[15px] text-gray-100" data-testid="cash-note">
                {senior
                  ? `💰 Senior mode: a fixed $${budget} to spend.`
                  : `💰 This month's sales: $${sales}.${running ? ` Running what you've built costs $${running} a month.` : ""}${savings > 0 ? ` You saved $${savings}.` : ""} That leaves $${budget} to grow the system.`}
              </p>
            )}
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-emerald-200" aria-label="Goals">
              {goalsOf(level, senior).map((goal) => (
                <li key={goal} className="flex items-center gap-1">
                  <span aria-hidden="true" className="text-emerald-400">✓</span>
                  {goal}
                </li>
              ))}
            </ul>
            {level.engine === "story" && (
              <p className="text-[13px] leading-relaxed text-gray-400">
                {level.number > 1
                  ? carried
                    ? "Your system from the last level is on the board. Grow it to fit this month. "
                    : "Your board starts empty, so build up the system this level needs first. "
                  : "Your board starts empty. Tap Add on any part of the flow to put something there, and tap the customer connection to turn on HTTPS. A part only works where it belongs. "}
                {level.musts.length > 0
                  ? `A senior reviewer fails the design on the spot without: ${level.musts.map((id) => kit.parts[id]?.name ?? id).join(", ")}.`
                  : "A senior reviewer still checks every design before it ships."}
              </p>
            )}
          </div>

          <div className={group}>
            <details className="group/terms" aria-label="Terms in this level">
              <summary className={summary}>
                <span>Terms in this level</span>
                <span className="text-gray-500">{terms.length} ›</span>
              </summary>
              <div className="flex flex-col gap-3 px-4 pb-4">
                <p className="text-[13px] text-gray-400">New to these? Tap a term to see what it is and when you&apos;d use it.</p>
                <ul className="flex flex-wrap gap-2">
                  {terms.map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => setSheet([t])} className="rounded-full bg-white/10 px-3 py-1.5 text-[13px] text-gray-100 active:bg-white/20">
                        {t.term}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
            <details>
              <summary className={summary}>
                <span>Scoring and Senior mode</span>
                <span className="text-gray-500">{senior ? "Senior ›" : "›"}</span>
              </summary>
              <div className="flex flex-col gap-3 px-4 pb-4">
                <p className="text-[13px] leading-relaxed text-gray-400">
                  Survive {level.waves.length} waves by building on the board, then answer {Math.ceil(level.quiz.length * QUIZ_PASS)} of {level.quiz.length} questions to clear the level.
                  Par is ${level.par}, the leanest build that holds every wave. Three stars need a build close to par.
                </p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={senior}
                  onClick={() => setSeniorMode(!senior)}
                  className="flex items-center justify-between gap-3 text-left"
                >
                  <span>
                    <span className="text-[15px] font-medium text-gray-50">🎓 Senior mode</span>
                    <span className="block text-[13px] text-gray-400">
                      {story ? "Every part is open from the start. " : ""}Budget is par plus 10%, and failures show only the numbers, not the reasons.
                    </span>
                  </span>
                  <span aria-hidden="true" className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${senior ? "bg-emerald-400" : "bg-white/20"}`}>
                    <span className={`h-6 w-6 rounded-full bg-white shadow transition-transform ${senior ? "translate-x-5" : ""}`} />
                  </span>
                  <span className="sr-only">{senior ? "On" : "Off"}</span>
                </button>
              </div>
            </details>
          </div>

          <div className="sticky bottom-2 z-10">
            <button type="button" className={`${primary} w-full shadow-lg`} onClick={begin}>
              Start wave 1 ▶
            </button>
          </div>
        </section>
      )}

      {phase === "wave" && (
        <>
          <section aria-label="This wave" className="flex flex-col gap-1">
            <p className="text-[13px] font-medium text-amber-300">
              Wave {wave + 1} of {level.waves.length}
              {senior ? " · 🎓 Senior" : ""}
            </p>
            <p className="text-xl font-semibold tracking-tight text-gray-50">{current.title}</p>
            <p className="text-[15px] leading-relaxed text-gray-300">{current.brief}</p>
            <button type="button" onClick={() => setSheet(terms)} className="self-start py-1 text-[13px] text-sky-300">
              Terms in this level
            </button>
            {runPhase === "build" && (current.opens?.length ?? 0) > 0 && (
              <p className="text-[13px] text-sky-200">
                New socket on the board: {current.opens?.map((id) => level.slots.find((s) => s.id === id)?.label).join(", ")}. Tap it to choose.
              </p>
            )}
          </section>

          <section aria-label="Status" className={`${group} grid grid-cols-4 divide-x divide-y-0 divide-white/10 text-center`}>
            <div className={`px-2 py-2 ${left < 0 ? "bg-red-400/15" : ""}`}>
              <p className="text-[11px] text-gray-400">{story ? "Cash" : "Coins"}</p>
              <p className="font-mono text-[15px] text-gray-50" data-testid="coins">
                ${left}
              </p>
            </div>
            <div className="px-2 py-2">
              <p className="text-[11px] text-gray-400">Clock</p>
              <p className="font-mono text-[15px] text-gray-50" data-testid="clock">
                0:{String(frame?.second ?? 0).padStart(2, "0")}
              </p>
            </div>
            {frame ? (
              (story && run
                ? [frame.gauges[0], { label: "Served", value: compact(run.frames.slice(0, frame.second + 1).reduce((sum, f) => sum + (f.served ?? 0), 0)) }]
                : frame.gauges
              )
                .slice(0, 2)
                .map((gauge, i) => (
                  <div key={`${gauge.label}-${i}`} className={`px-2 py-2 ${gauge.bad ? "bg-red-400/15" : ""}`}>
                    <p className="text-[11px] text-gray-400">{gauge.label}</p>
                    <p className="truncate font-mono text-[15px] text-gray-50">{gauge.value}</p>
                  </div>
                ))
            ) : (
              <div className="col-span-2 px-2 py-2">
                <p className="text-[11px] text-gray-400">Goal</p>
                <p className="text-[13px] leading-snug text-gray-50">{goalsOf(level)[0]}</p>
              </div>
            )}
          </section>
          <div className="flex items-center gap-2 font-mono text-xs text-gray-400" aria-label="Health">
            <span aria-hidden="true">❤️</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                data-testid="health"
                className={`h-full transition-all ${(frame?.health ?? 1) > 0.5 ? "bg-emerald-400" : (frame?.health ?? 1) > 0 ? "bg-amber-300" : "bg-red-400"}`}
                style={{ width: `${Math.round((frame?.health ?? 1) * 100)}%` }}
              />
            </div>
          </div>

          {frame?.event && (
            <p key={frame.second} role="status" className="pop rounded-xl border border-amber-300/60 bg-amber-300/10 p-3 text-center font-medium text-amber-200">
              {frame.event}
            </p>
          )}
          {frame?.cause && runPhase === "running" && !senior && <p className="text-center text-sm text-red-200">{frame.cause}</p>}

          {canvas && wiring ? (
            <>
              <StoryBoard
                kit={kit}
                canvas={canvas}
                wiring={wiring}
                editable={editable}
                running={runPhase === "running"}
                state={frame?.state}
                alive={frame?.alive}
                meters={boardMeters(frame?.meters ?? lastFrame?.meters)}
                staleMeters={!frame && Boolean(lastFrame)}
                selected={selected}
                moving={moving}
                settings={settingsByPart}
                unset={new Set(missing)}
                kindOf={kindOf}
                problems={problems}
                broke={broke}
                removable={removable}
                connections={connections}
                selectedConnection={linking}
                onAdd={openPicker}
                onRow={tapRow}
                onPart={tapPart}
                onRemove={takeOff}
                onConnection={tapConnection}
              />
              {editable && linking && (
                <ConnectionPanel
                  id={linking}
                  canvas={canvas}
                  loose={wiring.loose[CONNECTIONS.find((c) => c.id === linking)!.part]}
                  left={left}
                  removable={removable}
                  onSet={(on) => edit((c) => secure(c, linking as ConnectionId, on))}
                  onKind={(kind) => edit((c) => setKind(c, CONNECTIONS.find((x) => x.id === linking)!.part, kind))}
                  onExplain={setSheet}
                  onClose={() => setLinking(null)}
                />
              )}
              {editable && selected && (
                <NodePanel
                  id={selected}
                  canvas={canvas}
                  loose={wiring.loose[selected]}
                  left={left}
                  monthly={monthly}
                  moving={moving}
                  slots={settingsByPart[selected] ?? []}
                  board={board}
                  onMore={() => edit((c) => putIn(c, selected))}
                  onLess={() => takeOff(selected)}
                  onMove={() => setMoving((m) => !m)}
                  onKind={(kind) => edit((c) => setKind(c, selected, kind))}
                  onPick={(slot) => setPicking((p) => (p === slot ? null : slot))}
                  onExplain={setSheet}
                  onClose={() => {
                    setSelected(null);
                    setMoving(false);
                  }}
                />
              )}
              {editable && openHere.length > 0 && (
                <section aria-label="Design decisions" className="flex flex-col gap-2">
                  <h2 className="text-[13px] font-semibold text-gray-400">Decisions</h2>
                  <div className="flex flex-wrap gap-2">
                    {openHere.map((slot) => {
                      const option = chosenOption(level, board, slot.id);
                      const host = kit.parts[SLOT_HOST[slot.id]];
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setPicking((p) => (p === slot.id ? null : slot.id))}
                          aria-label={`${slot.label} socket`}
                          aria-expanded={picking === slot.id}
                          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-sm ${
                            option ? "border-sky-300/60 bg-sky-300/10" : "socket border-dashed border-amber-300 text-amber-200"
                          }`}
                        >
                          <span aria-hidden="true">{option ? option.icon : (host?.icon ?? "⚙️")}</span>
                          {option ? `${slot.label}: ${option.name}` : `${slot.label}: choose`}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
          <BoardView
            level={level}
            board={board}
            wave={wave}
            editable={editable}
            frame={frame}
            meters={frame?.meters ?? lastFrame?.meters}
            staleMeters={!frame && Boolean(lastFrame)}
            running={runPhase === "running"}
            picking={picking}
            broke={broke}
            onAdd={openPicker}
            onRemove={remove}
            onPick={(slot) => setPicking((p) => (p === slot ? null : slot))}
          />
          )}

          {editable && adding && (
            <PartPicker
              kit={kit}
              place={story ? rowLabel(adding) : (kit.tiers.find((t) => t.id === adding)?.label ?? adding)}
              parts={pickerParts(adding)}
              left={left}
              withKinds={story}
              kindOf={(part) => kindOf(part)}
              onAdd={addPart}
              removable={story ? removable : (id) => (board.bought[id] ?? 0) > 0}
              onRemove={(id) => (story ? takeOff(id) : remove(id))}
              onExplain={setSheet}
              onClose={() => setAdding(null)}
            />
          )}
          {editable && pickingSlot && (
            <SocketPicker
              slot={pickingSlot}
              board={board}
              left={left}
              tried={senior ? [] : (tried[pickingSlot.id] ?? [])}
              onChoose={(option) => choose(pickingSlot.id, option)}
              onClose={() => setPicking(null)}
              onExplain={setSheet}
            />
          )}

          {editable && (
            <>
              {tray.fresh.length > 0 && (
                <section aria-label="New parts" className="flex flex-col gap-2">
                  <h2 className="text-[13px] font-semibold text-gray-400">New {story ? "this level" : "this wave"}</h2>
                  <div className="flex flex-wrap gap-2">
                    {tray.fresh.filter((id) => kit.parts[id]).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => (story && connectionOf(id) ? tapConnection(connectionOf(id)!.id) : openPicker(story ? homeRow(id) : kit.parts[id].tier))}
                        aria-label={`Find ${kit.parts[id].name}`}
                        className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[13px] text-gray-100 active:bg-white/20"
                      >
                        <span aria-hidden="true">{kit.parts[id].icon}</span>
                        {kit.parts[id].name}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              {!senior && (
                <section aria-label="Clues" className="flex flex-col gap-2">
                  {levelClues.slice(0, clues).map((clue, i) => (
                    <p key={clue} className="rounded-xl border border-amber-300/40 bg-amber-300/5 p-3 text-sm text-amber-100">
                      <span className="font-medium">Clue {i + 1}: </span>
                      {clue}
                    </p>
                  ))}
                  {clues < levelClues.length && (
                    <button type="button" onClick={() => setClues(clues + 1)} className={`${secondary} text-sm`}>
                      {clues === 0 ? "Stuck? Get a clue" : "Still stuck? Get clue 2"}
                    </button>
                  )}
                </section>
              )}
              <div className="sticky bottom-2 z-10 flex items-center gap-3 rounded-[22px] bg-gray-900/80 p-2 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
                <div className="flex flex-col px-2 font-mono">
                  <span className="text-[10px] uppercase text-gray-400">{story ? "Cash" : "Coins"}</span>
                  <span className={`text-sm ${left < 0 ? "text-red-200" : "text-amber-200"}`}>${left}</span>
                </div>
                {loose.length > 0 && (
                  <span className="text-xs text-amber-200" data-testid="loose-note">
                    ⚠️ {loose.length} not working
                  </span>
                )}
                <button type="button" className={`${primary} flex-1`} disabled={missing.length > 0} onClick={startRun}>
                  {missing.length > 0
                    ? `Fill the ${lowerFirst(level.slots.find((s) => s.id === missing[0])?.label ?? "")} socket first`
                    : `Run wave ${wave + 1} ▶`}
                </button>
              </div>
            </>
          )}

          <div ref={panelRef} className="scroll-mt-4">
            {runPhase === "failed" && (
              <section className="flex flex-col gap-3 rounded-xl border border-red-400/60 bg-red-400/10 p-4">
                <p className="text-xl font-semibold text-red-200">💥 Down at {failedAt}</p>
                {senior ? (
                  <p className="text-gray-100">Senior mode: no hints. The numbers on each tier show where it broke.</p>
                ) : (
                  <p className="text-gray-100">{run?.cause}</p>
                )}
                {!senior && loose.length > 0 && (
                  <ul className="flex flex-col gap-1 text-sm text-amber-100" aria-label="Not working">
                    {loose.map((id) => (
                      <li key={id}>
                        ⚠️ {kit.parts[id].name} did nothing: {wiring?.loose[id]}
                      </li>
                    ))}
                  </ul>
                )}
                {!senior && heldChoices.map(({ slot, option }) => (
                  <p key={slot!.id} className="text-sm text-gray-300">
                    Your {slot!.label.toLowerCase()}, {option!.name}: {option!.why}
                  </p>
                ))}
                <button type="button" onClick={() => setRunPhase("build")} className="rounded-xl bg-white p-3 font-semibold text-gray-950 active:bg-gray-200">
                  Fix it and retry
                </button>
              </section>
            )}
            {runPhase === "held" && (
              <section className="flex flex-col gap-3 rounded-xl border border-emerald-400/60 bg-emerald-400/5 p-4">
                <p className="text-xl font-semibold text-emerald-200">✅ Wave {wave + 1} held!</p>
                {heldChoices.map(({ slot, option }) => (
                  <p key={slot!.id} className="text-sm text-gray-200">
                    {option!.correct ? "Right call" : "It held, but it's not the answer to defend"}: {option!.why}
                  </p>
                ))}
                <button type="button" className={primary} onClick={nextWave}>
                  {wave + 1 < level.waves.length ? `Next: wave ${wave + 2} ▶` : "On to the quiz 🏁"}
                </button>
              </section>
            )}
          </div>
        </>
      )}

      {phase === "quiz" && (
        <section className={card} aria-label="Quiz">
          <p className="text-[13px] text-amber-300 font-medium">
            Question {question + 1} of {level.quiz.length} · get {Math.ceil(level.quiz.length * QUIZ_PASS)} right to clear
          </p>
          <p className="text-lg font-medium">{level.quiz[question].prompt}</p>
          {level.quiz[question].options.map((option, i) => {
            const picked = answers[question];
            const tone =
              picked === null
                ? "border-white/15 bg-white/5"
                : option.correct
                  ? "border-emerald-400 bg-emerald-400/10"
                  : picked === i
                    ? "border-red-400 bg-red-400/10"
                    : "border-white/10 opacity-60";
            return (
              <button key={option.text} type="button" disabled={picked !== null} onClick={() => answer(i)} className={`${choice} ${tone}`}>
                {option.text}
              </button>
            );
          })}
          {answers[question] !== null && (
            <>
              <p className={level.quiz[question].options[answers[question]!].correct ? "text-emerald-200" : "text-amber-200"}>
                {level.quiz[question].options[answers[question]!].correct ? "Right. " : "Not quite. "}
                {level.quiz[question].options[answers[question]!].why ?? level.quiz[question].why}
                {!level.quiz[question].options[answers[question]!].correct && level.quiz[question].options[answers[question]!].why
                  ? ` ${level.quiz[question].why}`
                  : ""}
              </p>
              {question + 1 < level.quiz.length ? (
                <button type="button" className={primary} onClick={() => setQuestion(question + 1)}>
                  Next question
                </button>
              ) : quizDone && quizPassed ? (
                <button type="button" className={primary} onClick={finishQuiz}>
                  Clear the level 🏁
                </button>
              ) : (
                <>
                  <p className="text-amber-200">
                    You got {quizRight} of {level.quiz.length}. Read the answers above, then try the questions again.
                  </p>
                  <button type="button" className={secondary} onClick={finishQuiz}>
                    Try the quiz again
                  </button>
                </>
              )}
            </>
          )}
        </section>
      )}

      {phase === "done" && score && (
        <section className={card} aria-label="Level clear">
          <div className="flex items-center justify-between">
            <p className="text-xl font-semibold">Level clear!</p>
            <Stars count={score.stars} />
          </div>
          <table className="w-full text-sm" aria-label="Scorecard">
            <tbody>
              {score.lines.map((line) => (
                <tr key={line.label} className="border-b border-white/5">
                  <td className="py-1 text-gray-300">
                    {line.label}
                    {line.note && <span className="block text-xs text-gray-400">{line.note}</span>}
                  </td>
                  <td className={`py-1 text-right font-mono ${line.points === line.max ? "text-emerald-200" : "text-amber-200"}`}>
                    {line.points} / {line.max}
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
            <span className="text-[13px] text-gray-400 font-medium">Remember </span>
            {level.takeaway}
          </p>
          {monthly && (
            <p className="text-sm text-emerald-200" data-testid="kept">
              💰 You kept ${Math.max(0, left)}. It carries into next month, when sales grow again.
            </p>
          )}
          {next ? (
            <Link href={`/play/${next.id}`} className={primary}>
              {next.world === level.world
                ? "Next: "
                : level.world === STORY_WORLD
                  ? "Story cleared! Practice next: "
                  : `World ${level.world} cleared! Next: `}
              {next.label ?? next.id} {next.title}
            </Link>
          ) : (
            <Link href="/" className={primary}>
              Every world cleared! Back to the map
            </Link>
          )}
          <button type="button" onClick={restart} className={secondary}>
            Play again
          </button>
        </section>
      )}
    </div>
  );
}
