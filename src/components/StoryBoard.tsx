"use client";

import { COUNTABLE, FLOW_ROWS, partsIn, type Canvas, type Wiring } from "@/game/canvas";
import type { Kit, Slot, TierState } from "@/game/types";

// The story board: the request flow from your customers down, one row per part of it, and an
// operations row that watches it all. It starts empty. You put each part into the row you think
// it belongs in, and while a run plays, traffic flows down the rows and each one shows how it's doing.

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
  /** A part from the tray waiting for a row, or the selected part being moved. */
  placing: string | null;
  moving: boolean;
  /** Design decisions open on the board, by the part they belong to. */
  settings: Record<string, Slot[]>;
  /** Decisions still to make, by socket id. */
  unset: Set<string>;
  onRow: (row: string) => void;
  onPart: (id: string) => void;
}

export function StoryBoard({ kit, canvas, wiring, editable, running, state, alive, meters, staleMeters, selected, placing, moving, settings, unset, onRow, onPart }: StoryBoardProps) {
  const choosingRow = editable && (placing !== null || (moving && selected !== null));
  const what = placing ? kit.parts[placing]?.name : selected ? kit.parts[selected]?.name : "";

  function rowState(row: string, filled: boolean): TierState {
    if (!state) return filled ? "idle" : "missing";
    if (row === "ops") return worst.find((s) => OPS_TIERS.some((tier) => state[tier] === s)) ?? (filled ? "idle" : "missing");
    return state[row] ?? (filled ? "idle" : "missing");
  }

  function rowView(row: (typeof FLOW_ROWS)[number]) {
    const ids = partsIn(kit, canvas, row.id);
    const tone = rowState(row.id, ids.length > 0);
    const meter = meters?.[row.id];
    return (
      <div className={`rounded-xl border p-3 transition-colors ${rowStyle[tone]}`} data-testid={`tier-${row.id}`} data-state={tone}>
        <p className="mb-2 font-mono text-[11px] uppercase tracking-widest text-gray-400">{row.label}</p>
        <div className="flex flex-wrap gap-2">
          {ids.map((id) => {
            const part = kit.parts[id];
            const count = canvas.counts[id] ?? 0;
            const working = alive ? (alive[id] ?? 0) : count;
            const loose = Boolean(wiring.loose[id]);
            const needsChoice = (settings[id] ?? []).some((slot) => unset.has(slot.id));
            const down = running && working < count;
            return (
              <button
                key={id}
                type="button"
                data-testid={`part-${id}`}
                aria-label={`${part.name}${count > 1 ? ` ×${count}` : ""}${loose ? ", not working" : ""}`}
                aria-pressed={selected === id}
                disabled={!editable || choosingRow}
                onClick={() => onPart(id)}
                className={`pop flex items-center gap-1 rounded-lg border px-2 py-1 text-sm ${
                  down ? "border-red-400/60 bg-red-400/20 text-red-100" : loose && !running ? "border-dashed border-amber-300/70 bg-amber-300/5" : "border-transparent bg-white/10"
                } ${selected === id ? "ring-2 ring-sky-300" : ""}`}
              >
                <span aria-hidden="true">{down ? "💥" : part.icon}</span>
                {part.name}
                {count > 1 && <span className="font-mono text-xs text-sky-200">{down ? `${working}/${count}` : `×${count}`}</span>}
                {loose && !running && <span aria-hidden="true">⚠️</span>}
                {needsChoice && (
                  <span aria-hidden="true" className="socket rounded-full bg-amber-300 px-1 text-[10px] text-gray-950">
                    ⚙️
                  </span>
                )}
              </button>
            );
          })}
          {choosingRow && (
            <button
              type="button"
              onClick={() => onRow(row.id)}
              aria-label={`${moving ? `Move ${what} to` : `Put ${what} in`} ${row.label}`}
              className="rounded-lg border border-dashed border-sky-300 bg-sky-300/10 px-2 py-1 text-sm text-sky-100"
            >
              {moving ? "Move here" : "Put it here"}
            </button>
          )}
          {ids.length === 0 && !choosingRow && <span className="text-sm text-gray-500">Empty</span>}
        </div>
        {meter && (
          <p data-testid={`meter-${row.id}`} className={`mt-2 font-mono text-[11px] ${staleMeters ? "text-gray-400" : "text-gray-100"}`}>
            {staleMeters ? "Last run: " : ""}
            {meter}
          </p>
        )}
      </div>
    );
  }

  const flow = FLOW_ROWS.filter((row) => row.id !== "ops");
  const ops = FLOW_ROWS.find((row) => row.id === "ops")!;
  return (
    <section aria-label="Your system" className="flex flex-col items-stretch">
      <div className="rounded-xl border border-white/15 bg-white/5 p-2 text-center text-sm text-gray-300">👥 Users</div>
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
          </div>
        );
      })}
      <p className="mt-3 mb-1 text-center font-mono text-[11px] uppercase tracking-widest text-gray-500">Watching all of it</p>
      {rowView(ops)}
    </section>
  );
}

export const canCount = (id: string) => COUNTABLE.includes(id);
