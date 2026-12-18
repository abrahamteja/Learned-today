import type { StoryLevel } from "@/game/level";
import type { StoryMod, StorySpec } from "@/game/story";
import { parBuilds } from "../worlds/par-builds";

/** A story level as written: the id, the world, what's on the board at the start and the choices carried in are filled in. */
export type StoryDef = Omit<StoryLevel, "engine" | "id" | "world" | "start" | "spec"> & {
  spec: Omit<StorySpec, "carried">;
  /** Only the first level sets this. Later levels start with everything the level before ended with. */
  start?: Record<string, number>;
  /** The right design choice here, kept in place for every later level. */
  carries?: StoryMod;
};

export const storyId = (number: number) => `story-${number}`;

function merge(a: StoryMod, b: StoryMod): StoryMod {
  const gate = [...(a.gate ?? []), ...(b.gate ?? [])];
  const absorbs = [...(a.absorbs ?? []), ...(b.absorbs ?? [])];
  return { ...a, ...b, ...(gate.length ? { gate } : {}), ...(absorbs.length ? { absorbs } : {}) };
}

/** Turn the chapters into levels. Each level opens with the last one's leanest build already on the board. */
export function buildStory(defs: StoryDef[]): StoryLevel[] {
  let start: Record<string, number> = {};
  let carried: StoryMod = {};
  return defs.map((def, index) => {
    const { carries, start: first, spec, ...rest } = def;
    if (index === 0) start = { ...(first ?? {}) };
    const level: StoryLevel = {
      ...rest,
      engine: "story",
      id: storyId(def.number),
      world: 0,
      start: { ...start },
      spec: Object.keys(carried).length ? { ...spec, carried } : { ...spec },
    };
    // The next level starts with this one's board, plus what its leanest build bought.
    const bought = parBuilds[level.id] ?? {};
    start = { ...start };
    for (const [id, count] of Object.entries(bought)) start[id] = (start[id] ?? 0) + count;
    if (carries) carried = merge(carried, carries);
    return level;
  });
}
