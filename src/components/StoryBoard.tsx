"use client";

import { COUNTABLE, FLOW_ROWS, partsIn, type Canvas, type Wiring } from "@/game/canvas";
import type { Kind } from "@/game/kinds";
import type { Kit, Slot, TierState } from "@/game/types";

// The story board: the request flow from your customers down, one row per part of it, and an
// operations row that watches it all. It starts empty. Tap a row to pick what goes there. While a
// run plays, traffic flows down the rows and each one shows how it's doing. When something is in
// the wrong place, or the run breaks, the message sits on the row where it happened.

const rowStyle: Record<TierState, string> = {
  missing: "border-white/10 bg-white/[0.02]",
  idle: "border-white/15 bg-white/5",
  ok: "border-emerald-400/60 bg-emerald-400/5",
  hot: "border-amber-300/80 bg-amber-300/10",
  over: "border-red-400 bg-red-400/10 shake",
};
const dotColor: Record<TierState, string> = {
  missing: "bg-gray-600",
  idle: "bg-emerald-300",
  ok: "bg-emerald-300",
  hot: "bg-amber-300",
  over: "bg-red-400",
};

/** Engine tiers whose state the operations row shows. */
const OPS_TIERS = ["watch", "ship"];
const worst: TierState[] = ["over", "hot", "ok", "idle", "missing"];

export interface StoryBoardProps {
  kit: Kit;
  canvas: Canvas;
  wiring: Wiring;
  editable: boolean;
  running: boolean;
  /** Tier states this second, while a run plays. */
  state?: Record<string, TierState>;
  /** Working copies this second, while a run plays. */
  alive?: Record<string, number>;
  /** Numbers to show on each row: this second's, or the last run's. */
  meters?: Record<string, string>;
  staleMeters?: boolean;
  selected: string | null;
  /** The selected part is being moved: each row offers itself. */
  moving: boolean;
  /** Design decisions open on the board, by the part they belong to. */
  settings: Record<string, Slot[]>;
  /** Decisions still to make, by socket id. */
  unset: Set<string>;
  /** The technology each part runs as. */
  kindOf: (part: string) => Kind | undefined;
  /** Parts that do nothing where they are, with why, by row. */
  problems: Record<string, string[]>;
  /** Where the last run broke, and why. */
  broke?: { row: string; text: string };
  /** Whether one copy of a part can come off now. */
  removable: (id: string) => boolean;
  /** Security on the connections between parts, like HTTPS on the customers' connection. */
  connections: ConnectionView[];
  /** The connection whose settings are open. */
  selectedConnection: string | null;
  onAdd: (row: string) => void;
  onRow: (row: string) => void;
  onPart: (id: string) => void;
  onRemove: (id: string) => void;
  onConnection: (id: string) => void;
}

export interface ConnectionView {
  id: string;
  label: string;
  /** Secured. */
  on: boolean;
  /** What it reads as: "HTTPS" or "Plain HTTP". */
  text: string;
  /** The technology it runs, when secured. */
  kind?: string;
  /** Why it's secured but doing nothing. */
  loose?: string;
  /** Running a level: lit while traffic flows. */
  shown: boolean;
}

export function StoryBoard(props: StoryBoardProps) {
  const { kit, canvas, wiring, editable, running, state, alive, meters, staleMeters, selected, moving, settings, unset, kindOf, problems, broke } = props;
  const { removable, connections, selectedConnection, onAdd, onRow, onPart, onRemove, onConnection } = props;
  const choosingRow = editable && moving && selected !== null;
  const what = selected ? kit.parts[selected]?.name : "";

  function rowState(row: string, filled: boolean): TierState {
    if (!state) return filled ? "idle" : "missing";
    if (row === "ops") return worst.find((s) => OPS_TIERS.some((tier) => state[tier] === s)) ?? (filled ? "idle" : "missing");
    return state[row] ?? (filled ? "idle" : "missing");
  }

  function rowView(row: (typeof FLOW_ROWS)[number]) {
    const ids = partsIn(kit, canvas, row.id);
    const broken = broke?.row === row.id && !running;
    const tone = broken ? "over" : rowState(row.id, ids.length > 0);
    const meter = meters?.[row.id];
    const issues = running ? [] : (problems[row.id] ?? []);
    return (
      <div className={`rounded-xl border p-3 transition-colors ${rowStyle[tone]}`} data-testid={`tier-${row.id}`} data-state={tone}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="font-mono text-[11px] uppercase tracking-widest text-gray-400">{row.label}</p>
          {editable && !choosingRow && (
            <button
              type="button"
              onClick={() => onAdd(row.id)}
              aria-label={`Add to ${row.label}`}
              className="rounded-full border border-emerald-300/60 bg-emerald-300/10 px-3 py-1 text-xs font-medium text-emerald-100 active:bg-emerald-300/25"
            >
              ＋ Add
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {ids.map((id) => {
            const part = kit.parts[id];
            const count = canvas.counts[id] ?? 0;
            const working = alive ? (alive[id] ?? 0) : count;
            const loose = Boolean(wiring.loose[id]);
            const needsChoice = (settings[id] ?? []).some((slot) => unset.has(slot.id));
            const down = running && working < count;
            const kind = kindOf(id);
            return (
              <span key={id} className="flex items-stretch">
              <button
                type="button"
                data-testid={`part-${id}`}
                aria-label={`${part.name}${kind ? ` (${kind.name})` : ""}${count > 1 ? ` ×${count}` : ""}${loose ? ", not working" : ""}`}
                aria-pressed={selected === id}
                disabled={!editable || choosingRow}
                onClick={() => onPart(id)}
                className={`pop flex items-center gap-1 rounded-lg border px-2 py-1 text-left text-sm ${
                  down ? "border-red-400/60 bg-red-400/20 text-red-100" : loose && !running ? "border-dashed border-amber-300/70 bg-amber-300/5" : "border-transparent bg-white/10"
                } ${selected === id ? "ring-2 ring-sky-300" : ""}`}
              >
                <span aria-hidden="true">{down ? "💥" : part.icon}</span>
                <span className="flex flex-col leading-tight">
                  <span>{part.name}</span>
                  {kind && <span className="text-[10px] text-sky-200">{kind.name}</span>}
                </span>
                {count > 1 && <span className="font-mono text-xs text-sky-200">{down ? `${working}/${count}` : `×${count}`}</span>}
                {loose && !running && <span aria-hidden="true">⚠️</span>}
                {needsChoice && (
                  <span aria-hidden="true" className="socket rounded-full bg-amber-300 px-1 text-[10px] text-gray-950">
                    ⚙️
                  </span>
                )}
              </button>
              {editable && !choosingRow && removable(id) && (
                <button
                  type="button"
                  onClick={() => onRemove(id)}
                  aria-label={count > 1 ? `Take one ${part.name} off` : `Take ${part.name} off`}
                  className="-ml-1 rounded-r-lg border border-l-0 border-white/10 bg-white/5 px-2 text-sm text-gray-300 active:bg-red-400/30"
                >
                  ×
                </button>
              )}
              </span>
            );
          })}
          {choosingRow && (
            <button
              type="button"
              onClick={() => onRow(row.id)}
              aria-label={`Move ${what} to ${row.label}`}
              className="rounded-lg border border-dashed border-sky-300 bg-sky-300/10 px-2 py-1 text-sm text-sky-100"
            >
              Move here
            </button>
          )}
          {ids.length === 0 && !choosingRow && <span className="text-sm text-gray-500">{editable ? "Empty: tap ＋ Add" : "Empty"}</span>}
        </div>
        {issues.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1 text-xs text-amber-100" data-testid={`problems-${row.id}`}>
            {issues.map((issue) => (
              <li key={issue}>⚠️ {issue}</li>
            ))}
          </ul>
        )}
        {broken && broke && (
          <p className="mt-2 rounded-lg bg-red-400/15 p-2 text-xs text-red-100" data-testid={`broke-${row.id}`}>
            💥 {broke.text}
          </p>
        )}
        {meter && (
          <p data-testid={`meter-${row.id}`} className={`mt-2 font-mono text-[11px] ${staleMeters ? "text-gray-400" : "text-gray-100"}`}>
            {staleMeters ? "Last run: " : ""}
            {meter}
          </p>
        )}
      </div>
    );
  }

  function connectionView(id: string) {
    const c = connections.find((x) => x.id === id);
    if (!c || !c.shown) return null;
    return (
      <div className="flex flex-col items-center gap-1 py-1">
        <button
          type="button"
          disabled={!editable || choosingRow}
          onClick={() => onConnection(c.id)}
          aria-pressed={selectedConnection === c.id}
          aria-label={`${c.label}: ${c.text}`}
          data-testid={`link-${c.id}`}
          className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
            c.on && !c.loose ? "border-emerald-300/70 bg-emerald-300/10 text-emerald-100" : "border-dashed border-amber-300/70 bg-amber-300/5 text-amber-100"
          } ${selectedConnection === c.id ? "ring-2 ring-sky-300" : ""}`}
        >
          <span aria-hidden="true">{c.on ? "🔒" : "🔓"}</span>
          <span className="text-gray-300">{c.label}:</span>
          <span className="font-medium">
            {c.text}
            {c.kind ? ` · ${c.kind}` : ""}
          </span>
          {editable && <span className="text-gray-400">✎</span>}
        </button>
        {c.loose && !running && <p className="text-center text-xs text-amber-100">⚠️ {c.loose}</p>}
      </div>
    );
  }

  const flow = FLOW_ROWS.filter((row) => row.id !== "ops");
  const ops = FLOW_ROWS.find((row) => row.id === "ops")!;
  return (
    <section aria-label="Your system" className="flex flex-col items-stretch">
      <div className="rounded-xl border border-white/15 bg-white/5 p-2 text-center text-sm text-gray-300">👥 Users</div>
      {connectionView("customer")}
      {flow.map((row) => {
        const tone = state?.[row.id] ?? "idle";
        return (
          <div key={row.id} className="flex flex-col items-stretch">
            <div className="relative mx-auto h-6 w-px bg-white/20" aria-hidden="true">
              {running && tone !== "missing" && (
                <>
                  <span className={`flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full ${dotColor[tone]}`} />
                  <span className={`flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full ${dotColor[tone]} [animation-delay:0.2s]`} />
                  <span className={`flow-dot absolute -left-[3px] h-1.5 w-1.5 rounded-full ${dotColor[tone]} [animation-delay:0.4s]`} />
                </>
              )}
            </div>
            {rowView(row)}
            {row.id === "app" && connectionView("services")}
          </div>
        );
      })}
      <p className="mt-3 mb-1 text-center font-mono text-[11px] uppercase tracking-widest text-gray-500">Watching all of it</p>
      {rowView(ops)}
    </section>
  );
}

export const canCount = (id: string) => COUNTABLE.includes(id);
