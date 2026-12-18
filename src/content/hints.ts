// Help for players who don't know the words yet: which glossary terms each part, socket and level
// uses, and two clues per level, read from its leanest build.
import type { GameLevel } from "@/game/level";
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
  const tiers = kit.tiers
    .filter((t) => build.some(([id]) => kit.parts[id]?.tier === t.id))
    .map((t) => t.label);
  const parts = build.map(([id, n]) => `${kit.parts[id]?.name ?? id} ×${n}`);
  const story = level.engine === "story";
  const first = `The leanest build only adds parts to ${tiers.length > 1 ? "these tiers" : "this tier"} on the ${story ? "canvas" : "board"}: ${andList(tiers)}. Everything else is enough as it is.`;
  const wired = story ? ", each one linked to the parts it serves" : "";
  const second = `By the last wave, the leanest build has bought ${andList(parts)}${wired}${sockets ? ", with the right choice in every socket" : ""}.`;
  return [first, second];
}
