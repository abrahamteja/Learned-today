// Help for players who don't know the words yet: which glossary terms each part, socket and level
// uses, and two clues per level, read from its leanest build.
import type { GameLevel } from "@/game/level";
import { FLOW_ROWS, connectionOf, homeRow } from "@/game/canvas";
import { kitFor, trayFor } from "@/game/play";
import type { PartDef, Slot } from "@/game/types";
import { termsIn, type Term } from "./glossary";
import { parBuilds } from "./worlds/par-builds";

/** The terms behind a part: what its name means first, then words from its note. */
export function partTerms(part: PartDef): Term[] {
  const named = termsIn(part.name);
  return [...named, ...termsIn(part.blurb).filter((t) => !named.includes(t))];
}

export const slotTerms = (slot: Slot): Term[] =>
  termsIn(slot.label, slot.question, ...slot.options.flatMap((o) => [o.name, o.blurb]));

/** Every term a level uses, from its problem, waves, parts, sockets and quiz. */
export function levelTerms(level: GameLevel): Term[] {
  const kit = kitFor(level);
  // Story levels start with everything built so far; list only what this level brings in, or the list grows every level.
  const started = level.engine === "story" ? [] : Object.keys(level.start);
  const parts = [...started, ...trayFor(level, level.waves.length - 1)].map((id) => kit.parts[id]).filter(Boolean);
  return termsIn(
    level.prompt,
    level.brief,
    level.teaches,
    level.takeaway,
    ...level.facts,
    ...level.waves.flatMap((w) => [w.title, w.brief]),
    ...parts.flatMap((p) => [p.name, p.blurb]),
    ...level.slots.flatMap((s) => [s.label, s.question, ...s.options.flatMap((o) => [o.name, o.blurb])]),
    ...level.quiz.flatMap((q) => [q.prompt, q.why, ...q.options.map((o) => o.text)]),
  );
}

const andList = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/** Two clues, gentle first: which tiers need parts, then which parts. */
export function cluesFor(level: GameLevel): [string, string] {
  const kit = kitFor(level);
  const build = Object.entries(parBuilds[level.id] ?? {}).filter(([, n]) => n > 0);
  const sockets = level.slots.length > 0;
  if (build.length === 0) {
    return [
      "You don't need to buy any parts. Every wave is won in the sockets.",
      "For each socket, tap What do these mean? and ask what the wave's twist would break.",
    ];
  }
  const story = level.engine === "story";
  // Story mode's board is the request flow, so its clues name parts of the flow, not the engine's tiers.
  // Security set on a connection, like HTTPS, is named by its connection, not by a row.
  const tiers = story
    ? [
        ...FLOW_ROWS.filter((row) => build.some(([id]) => !connectionOf(id) && homeRow(id) === row.id)).map((row) => row.label),
        ...build.flatMap(([id]) => (connectionOf(id) ? [`the ${connectionOf(id)!.label.toLowerCase()}`] : [])),
      ]
    : kit.tiers.filter((t) => build.some(([id]) => kit.parts[id]?.tier === t.id)).map((t) => t.label);
  const parts = build.map(([id, n]) =>
    story && connectionOf(id) ? `${connectionOf(id)!.on} on the ${connectionOf(id)!.label.toLowerCase()}` : `${kit.parts[id]?.name ?? id} ×${n}`,
  );
  const first = story
    ? `The leanest build adds parts in ${tiers.length > 1 ? "these places" : "this place"} in the flow: ${andList(tiers)}.${Object.keys(level.start).length > 0 ? " Everything you built last level is enough as it is." : ""}`
    : `The leanest build only adds parts to ${tiers.length > 1 ? "these tiers" : "this tier"} on the board: ${andList(tiers)}. Everything else is enough as it is.`;
  const placed = story ? ", each one where it belongs in the flow" : "";
  const second = `By the last wave, the leanest build has bought ${andList(parts)}${placed}${sockets ? ", with the right choice in every socket" : ""}.`;
  return [first, second];
}
