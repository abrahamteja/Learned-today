"use client";

import { useState } from "react";
import type { Term } from "@/content/glossary";
import { partTerms } from "@/content/hints";
import { kindsOf, type Kind } from "@/game/kinds";
import type { Kit, PartDef } from "@/game/types";

// The parts picker: tap a part of the system and pick what goes there, the way a diagram tool's
// component library works. Parts that do their job in that place come first. In story mode the rest
// sit underneath, since you can put anything anywhere and find out on the board that it does nothing
// there. A part that comes in several technologies, like a database, lists each one to pick from.

export interface PickerPart {
  id: string;
  /** Does its job in this place. */
  fits: boolean;
  /** Copies on the board now. */
  count: number;
  /** On the board, and only one is allowed. */
  full: boolean;
  /** New this level. */
  fresh?: boolean;
  /** Where it already sits, when that's somewhere else. */
  elsewhere?: string;
}

export interface PartPickerProps {
  kit: Kit;
  /** The place being added to, like "Database". */
  place: string;
  parts: PickerPart[];
  left: number;
  /** Show the technologies a part comes in. */
  withKinds: boolean;
  /** The technology each part on the board runs as. */
  kindOf: (part: string) => Kind | undefined;
  onAdd: (part: string, kind?: string) => void;
  /** Whether one copy of a part can come off now. */
  removable: (part: string) => boolean;
  onRemove: (part: string) => void;
  onExplain: (terms: Term[]) => void;
  onClose: () => void;
}

const matches = (part: PartDef, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const words = [part.name, part.blurb, ...kindsOf(part.id).map((k) => k.name)].join(" ").toLowerCase();
  return words.includes(q);
};

export function PartPicker({ kit, place, parts, left, withKinds, kindOf, onAdd, removable, onRemove, onExplain, onClose }: PartPickerProps) {
  const [query, setQuery] = useState("");
  const shown = parts.filter((p) => kit.parts[p.id] && matches(kit.parts[p.id], query));
  const searching = query.trim() !== "";
  const here = searching ? shown : shown.filter((p) => p.fits);
  const rest = searching ? [] : shown.filter((p) => !p.fits);

  function item(entry: PickerPart) {
    const part = kit.parts[entry.id];
    const kinds = withKinds ? kindsOf(entry.id) : [];
    const current = entry.count > 0 ? kindOf(entry.id) : undefined;
    const tooDear = part.cost > left;
    const explain = partTerms(part);
    const again = withKinds && entry.count > 0 && !entry.full;
    return (
      <li key={entry.id} className="flex flex-col gap-2 rounded-xl border border-white/15 bg-white/5 p-3" data-testid={`pick-${entry.id}`}>
        <div className="flex items-start justify-between gap-2">
          <p className="font-medium text-gray-50">
            <span aria-hidden="true">{part.icon} </span>
            {part.name}
            {entry.fresh && <span className="ml-2 rounded bg-amber-300 px-1 align-middle text-[10px] font-semibold text-gray-950">NEW</span>}
          </p>
          <span className="shrink-0 font-mono text-sm text-amber-200">{entry.full ? "on the board" : `$${part.cost}`}</span>
        </div>
        <p className="text-xs text-gray-300">{part.blurb}</p>
        {entry.count > 0 && (
          <p className="text-xs text-sky-200">
            {entry.count > 1 ? `×${entry.count} on the board` : "On the board"}
            {current ? `, running ${current.name}` : ""}
            {entry.elsewhere ? `, in ${entry.elsewhere}` : ""}
          </p>
        )}
        {kinds.length > 0 && !entry.full ? (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={`${part.name} types`}>
            {kinds.map((kind) => {
              const locked = entry.count > 0 && current?.id !== kind.id;
              return (
                <button
                  key={kind.id}
                  type="button"
                  disabled={tooDear || locked}
                  onClick={() => onAdd(entry.id, kind.id)}
                  aria-label={`${again ? "Add another" : "Add"} ${part.name}: ${kind.name}`}
                  className="flex flex-col rounded-lg border border-white/15 bg-white/5 p-2 text-left active:bg-white/15 disabled:opacity-40"
                >
                  <span className="text-sm font-medium text-gray-50">{kind.name}</span>
                  <span className="text-[11px] leading-snug text-gray-400">{kind.blurb}</span>
                </button>
              );
            })}
          </div>
        ) : (
          !entry.full && (
            <button
              type="button"
              disabled={tooDear}
              onClick={() => onAdd(entry.id)}
              aria-label={`${again ? "Add another" : "Add"} ${part.name}`}
              className="self-start rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-gray-950 active:bg-emerald-300 disabled:opacity-40"
            >
              {again ? "Add another" : "Add"}
            </button>
          )
        )}
        {kinds.length > 0 && entry.count > 0 && !entry.full && (
          <p className="text-[11px] text-gray-400">Every copy runs the same technology. Change it from the part on the board.</p>
        )}
        {tooDear && !entry.full && <p className="text-[11px] text-red-200">Not enough cash left.</p>}
        {entry.count > 0 && removable(entry.id) && (
          <button
            type="button"
            onClick={() => onRemove(entry.id)}
            aria-label={entry.count > 1 ? `Take one ${part.name} off` : `Take ${part.name} off`}
            className="self-start rounded-lg border border-red-300/50 px-3 py-1 text-xs text-red-100 active:bg-red-400/20"
          >
            {entry.count > 1 ? "Take one off" : "Take it off"}
          </button>
        )}
        {explain.length > 0 && (
          <button
            type="button"
            onClick={() => onExplain(explain)}
            aria-label={`What is ${part.name}?`}
            className="self-start text-xs text-sky-200 underline underline-offset-2"
          >
            ⓘ What is it?
          </button>
        )}
      </li>
    );
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/60 p-2" onClick={onClose}>
      <section
        role="dialog"
        aria-label={`Add to ${place}`}
        onClick={(e) => e.stopPropagation()}
        className="pop flex max-h-[85vh] w-full max-w-md flex-col gap-3 rounded-2xl border border-white/15 bg-gray-900 p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-50">Add to {place}</h2>
          <span className="font-mono text-sm text-amber-200">${left} left</span>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search: Postgres, queue, S3…"
          aria-label="Search parts"
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-gray-50 placeholder:text-gray-500"
        />
        <div className="flex flex-col gap-3 overflow-y-auto">
          {here.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-200">{searching ? "Matches" : `Works in ${place}`}</p>
              <ul className="flex flex-col gap-2">{here.map(item)}</ul>
            </div>
          )}
          {here.length === 0 && <p className="text-sm text-gray-400">{searching ? "No part matches that." : "Nothing in your parts works here yet."}</p>}
          {rest.length > 0 && (
            <details className="flex flex-col gap-2">
              <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-widest text-gray-400">Every other part ({rest.length})</summary>
              <ul className="mt-2 flex flex-col gap-2">{rest.map(item)}</ul>
            </details>
          )}
        </div>
        <button type="button" onClick={onClose} className="rounded-xl bg-white p-3 font-semibold text-gray-950 active:bg-gray-200">
          Done
        </button>
      </section>
    </div>
  );
}
