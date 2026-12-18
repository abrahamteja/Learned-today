import type { GameLevel } from "@/game/level";
import { chapters, storyLevels } from "../story";
import { world1 } from "./world-1";
import { world2 } from "./world-2";
import { world3 } from "./world-3";
import { world4 } from "./world-4";
import { world5 } from "./world-5";
import { world6 } from "./world-6";

export interface World {
  number: number;
  name: string;
  tagline: string;
  levels: GameLevel[];
  /** Topics for worlds that aren't built yet. */
  coming: string[];
  /** Story mode groups its levels into chapters. */
  chapters?: { number: number; name: string; tagline: string }[];
}

/** World 0 is story mode: one company grows from one server to many services. The numbered worlds are practice. */
export const STORY_WORLD = 0;

export const worlds: World[] = [
  {
    number: STORY_WORLD,
    name: "Story mode",
    tagline: "Grow Rootcart from one server to a company of many services, one level at a time",
    levels: storyLevels,
    coming: [],
    chapters,
  },
  {
    number: 1,
    name: "Web scale",
    tagline: "Interview problems end to end: DNS, proxies, caches, database types, shards",
    levels: world1,
    coming: [],
  },
  {
    number: 2,
    name: "DevOps",
    tagline: "Ship safely and stay up: pipelines, canaries, schema changes, autoscaling, alerts",
    levels: world2,
    coming: [],
  },
  {
    number: 3,
    name: "Data engineering",
    tagline: "Keep data fresh and right: streaming, Kafka, partition keys, warehouses, backfills",
    levels: world3,
    coming: [],
  },
  {
    number: 4,
    name: "MLOps",
    tagline: "Ship models and keep them right: features, registries, GPUs, drift",
    levels: world4,
    coming: [],
  },
  {
    number: 5,
    name: "AI engineering",
    tagline: "Build on model providers: retrieval, context size, gateways, caching, evals",
    levels: world5,
    coming: [],
  },
  {
    number: 6,
    name: "Security",
    tagline: "Stay up and keep attackers out: secrets, firewalls, DMZs, TLS, HSMs, zero trust",
    levels: world6,
    coming: [],
  },
];

/** Every playable level, in play order. */
export const levels: GameLevel[] = worlds.flatMap((world) => world.levels);

export function getLevel(id: string): GameLevel | undefined {
  return levels.find((level) => level.id === id);
}

export function nextLevel(id: string): GameLevel | undefined {
  const index = levels.findIndex((level) => level.id === id);
  return index === -1 ? undefined : levels[index + 1];
}

/** The first level of every world is always open, so a player can start anywhere. The rest open in order. */
export function isUnlocked(id: string, cleared: (id: string) => boolean): boolean {
  const index = levels.findIndex((level) => level.id === id);
  if (index < 0) return false;
  if (levels[index].number === 1) return true;
  return cleared(levels[index - 1].id);
}

export function worldName(number: number): string {
  return worlds.find((world) => world.number === number)?.name ?? "";
}

/** What a level is called in text: "Level 3" in story mode, "Level 2-4" in a practice world. */
export function levelName(level: { id: string; world: number; number: number }): string {
  return level.world === STORY_WORLD ? `Level ${level.number}` : `Level ${level.id}`;
}

/** The short code on a level's map stop: "3" in story mode, "2-4" in a practice world. */
export function levelBadge(level: { id: string; world: number; number: number }): string {
  return level.world === STORY_WORLD ? String(level.number) : level.id;
}

/** Where a level lives, like "Story mode" or "World 2: DevOps". */
export function placeName(world: number): string {
  return world === STORY_WORLD ? worldName(world) : `World ${world}: ${worldName(world)}`;
}
