"use client";

import {
  COLS,
  COUNTABLE,
  ROWS,
  RULES,
  USERS,
  USERS_CELL,
  canLink,
  ends,
  type Canvas,
  type Wiring,
} from "@/game/canvas";
import type { Kit, Slot, TierState } from "@/game/types";

// The story canvas: a grid where every part sits where you put it, with arrows for the links you
// drew. While a run plays, the arrows carry traffic and each part lights up with how it's doing.

const CELL_W = 100;
const CELL_H = 80;
const BOX_W = 88;
const BOX_H = 64;

const stateRing: Record<TierState, string> = {
  missing: "border-white/20",
  idle: "border-white/25",
  ok: "border-emerald-400",
  hot: "border-amber-300",
  over: "border-red-400 shake",
};
const lineColor: Record<TierState, string> = {
  missing: "stroke-gray-500",
  idle: "stroke-emerald-300",
  ok: "stroke-emerald-300",
  hot: "stroke-amber-300",
  over: "stroke-red-400",
};

const arrowFill: Record<string, string> = {
  idle: "fill-emerald-300",
  hot: "fill-amber-300",
  over: "fill-red-400",
  missing: "fill-gray-500",
};

const center = (cell: number) => ({ x: (cell % COLS) * CELL_W + CELL_W / 2, y: Math.floor(cell / COLS) * CELL_H + CELL_H / 2 });

/** Where a line from a to b leaves a's box and enters b's, so its arrowhead sits on b's edge. */
function trim(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.min(dx ? BOX_W / 2 / Math.abs(dx) : Infinity, dy ? BOX_H / 2 / Math.abs(dy) : Infinity, 0.5);
  return { x1: a.x + dx * t, y1: a.y + dy * t, x2: b.x - dx * (t + 0.04), y2: b.y - dy * (t + 0.04) };
}

export interface CanvasBoardProps {
  kit: Kit;
  canvas: Canvas;
  wiring: Wiring;
  editable: boolean;
  running: boolean;
  /** Tier states this second, while a run plays. */
  state?: Record<string, TierState>;
  /** Working copies this second, while a run plays. */
  alive?: Record<string, number>;
  selected: string | null;
  /** A part waiting for an empty square, or the selected part being moved. */
  placing: string | null;
  moving: boolean;
  /** Design decisions open on the canvas, by the part they belong to. */
  settings: Record<string, Slot[]>;
  /** Decisions still to make, by socket id. */
  unset: Set<string>;
  onCell: (cell: number) => void;
  onNode: (id: string) => void;
}

export function CanvasBoard({ kit, canvas, wiring, editable, running, state, alive, selected, placing, moving, settings, unset, onCell, onNode }: CanvasBoardProps) {
  const cells: Record<string, number> = { [USERS]: USERS_CELL, ...canvas.cells };
  const taken = new Set(Object.values(cells));
  const choosingCell = editable && (placing !== null || moving);
  const partState = (id: string): TierState => {
    if (!state || id === USERS) return "idle";
    if (wiring.loose[id]) return "missing";
    return state[kit.parts[id]?.tier] ?? "idle";
  };
  const linkable = (id: string) => editable && !choosingCell && selected !== null && selected !== id && (canLink(selected, id) || canLink(id, selected));

  return (
    <section aria-label="Your system" className="relative w-full select-none" style={{ aspectRatio: `${COLS * CELL_W} / ${ROWS * CELL_H}` }}>
      <svg viewBox={`0 0 ${COLS * CELL_W} ${ROWS * CELL_H}`} className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          {(["idle", "hot", "over", "missing"] as const).map((tone) => (
            <marker key={tone} id={`arrow-${tone}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className={arrowFill[tone]} />
            </marker>
          ))}
        </defs>
        {Array.from({ length: COLS * ROWS }, (_, cell) =>
          taken.has(cell) ? null : (
            <rect
              key={cell}
              x={(cell % COLS) * CELL_W + (CELL_W - BOX_W) / 2}
              y={Math.floor(cell / COLS) * CELL_H + (CELL_H - BOX_H) / 2}
              width={BOX_W}
              height={BOX_H}
              rx={10}
              className={choosingCell ? "fill-sky-300/10 stroke-sky-300/60" : "fill-white/[0.02] stroke-white/10"}
              strokeDasharray="4 4"
            />
          ),
        )}
        {canvas.links.map((link) => {
          const [from, to] = ends(link);
          if (cells[from] === undefined || cells[to] === undefined) return null;
          const tone = running ? partState(to) : wiring.loose[to] || wiring.loose[from] ? "missing" : "idle";
          const marker = tone === "ok" ? "idle" : tone;
          const { x1, y1, x2, y2 } = trim(center(cells[from]), center(cells[to]));
          return (
            <line
              key={link}
              data-testid={`link-${link}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={2.5}
              markerEnd={`url(#arrow-${marker})`}
              className={`${lineColor[tone]} ${running && tone !== "missing" ? "flow-line" : running ? "" : "opacity-70"}`}
            />
          );
        })}
      </svg>

      {choosingCell &&
        Array.from({ length: COLS * ROWS }, (_, cell) =>
          taken.has(cell) ? null : (
            <button
              key={cell}
              type="button"
              aria-label={`Empty square ${cell + 1}`}
              onClick={() => onCell(cell)}
              className="absolute rounded-xl"
              style={{ left: `${((cell % COLS) / COLS) * 100}%`, top: `${(Math.floor(cell / COLS) / ROWS) * 100}%`, width: `${100 / COLS}%`, height: `${100 / ROWS}%` }}
            />
          ),
        )}

      {Object.entries(cells).map(([id, cell]) => {
        const part = kit.parts[id];
        const count = id === USERS ? 1 : (canvas.counts[id] ?? 0);
        const working = alive && id !== USERS ? (alive[id] ?? 0) : count;
        const loose = Boolean(wiring.loose[id]);
        const tone = partState(id);
        const needsChoice = (settings[id] ?? []).some((slot) => unset.has(slot.id));
        const isSelected = selected === id;
        const target = linkable(id);
        return (
          <button
            key={id}
            type="button"
            data-testid={`node-${id}`}
            data-state={tone}
            aria-label={`${id === USERS ? "Users" : part.name}${count > 1 ? ` ×${count}` : ""}${loose ? ", not wired" : ""}`}
            aria-pressed={isSelected}
            onClick={() => onNode(id)}
            disabled={choosingCell}
            className={`pop absolute flex flex-col items-center justify-center rounded-xl border-2 px-1 text-center leading-tight transition-colors ${
              id === USERS ? "bg-gray-800" : "bg-gray-900"
            } ${stateRing[tone]} ${isSelected ? "ring-2 ring-sky-300 ring-offset-1 ring-offset-gray-950" : ""} ${
              target ? "border-dashed border-sky-300" : ""
            } ${loose && !running ? "border-dashed border-amber-300/70" : ""}`}
            style={{
              left: `${((cell % COLS) / COLS) * 100 + (((CELL_W - BOX_W) / 2) / (COLS * CELL_W)) * 100}%`,
              top: `${(Math.floor(cell / COLS) / ROWS) * 100 + (((CELL_H - BOX_H) / 2) / (ROWS * CELL_H)) * 100}%`,
              width: `${(BOX_W / (COLS * CELL_W)) * 100}%`,
              height: `${(BOX_H / (ROWS * CELL_H)) * 100}%`,
            }}
          >
            <span aria-hidden="true" className="text-lg leading-none">
              {id === USERS ? "👥" : working < count ? "💥" : part.icon}
            </span>
            <span className="line-clamp-2 text-[10px] font-medium text-gray-100">{id === USERS ? "Users" : part.name}</span>
            {count > 1 && (
              <span className="absolute -right-1.5 -top-1.5 rounded-full bg-sky-300 px-1.5 font-mono text-[10px] font-semibold text-gray-950">
                {working < count ? `${working}/${count}` : `×${count}`}
              </span>
            )}
            {loose && !running && (
              <span aria-hidden="true" className="absolute -left-1.5 -top-1.5 text-xs">
                ⚠️
              </span>
            )}
            {needsChoice && (
              <span aria-hidden="true" className="socket absolute -bottom-1.5 -right-1.5 rounded-full bg-amber-300 px-1 text-[10px] text-gray-950">
                ⚙️
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
}

/** Parts this one is usually linked with, as a short line: what sends to it and what it sends to. */
export function wiringHint(kit: Kit, id: string): string {
  const rule = RULES[id] ?? {};
  const name = (p: string) => (p === USERS ? "Users" : (kit.parts[p]?.name ?? p));
  const parts: string[] = [];
  const list = (ids: readonly string[], word: string) => {
    const names = ids.map(name);
    return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${word} ${names.at(-1)}`;
  };
  if (rule.every) parts.push(`each ${list(rule.every, "and")} on the canvas must link to it`);
  if (rule.from) parts.push(`it takes links from ${list(rule.from, "or")}`);
  if (rule.to) parts.push(`it links on to ${list(rule.to, "or")}`);
  if (id === "tls") parts.push("link it to the part Users link to");
  if (!parts.length) return "";
  const text = parts.join("; ");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

export const canCount = (id: string) => COUNTABLE.includes(id);
