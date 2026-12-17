import type { GameLevel } from "@/game/level";
import { world1 } from "./world-1";
import { world2 } from "./world-2";
import { world3 } from "./world-3";

export interface World {
  number: number;
  name: string;
  tagline: string;
  levels: GameLevel[];
  /** Topics for worlds that aren't built yet. */
  coming: string[];
}

export const worlds: World[] = [
  {
    number: 1,
    name: "Web scale",
    tagline: "Classic interview problems: shorteners, rate limits, feeds, photos, flash sales",
    levels: world1,
    coming: [],
  },
  {
    number: 2,
    name: "DevOps",
    tagline: "Ship safely and stay up: pipelines, canaries, autoscaling, alerts",
    levels: world2,
    coming: [],
  },
  {
    number: 3,
    name: "Data engineering",
    tagline: "Keep data fresh and right: streaming, Kafka, warehouses, backfills",
    levels: world3,
    coming: [],
  },
  {
    number: 4,
    name: "MLOps",
    tagline: "Get models to production and keep them right",
    levels: [],
    coming: ["Feature store", "Training pipeline", "Model registry", "Serving", "Boss: model drift"],
  },
  {
    number: 5,
    name: "AI engineering",
    tagline: "RAG, gateways, evals and cost",
    levels: [],
    coming: ["Vector database", "LLM gateway", "Semantic cache", "Evals", "Boss: the runaway token bill"],
  },
  {
    number: 6,
    name: "Security",
    tagline: "Keys, secrets and the edge",
    levels: [],
    coming: ["HSM and key management", "Secrets", "Web firewall", "Zero trust", "Boss: the leaked key"],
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

/** Like Mario: a level opens once the one before it is cleared. */
export function isUnlocked(id: string, cleared: (id: string) => boolean): boolean {
  const index = levels.findIndex((level) => level.id === id);
  if (index <= 0) return index === 0;
  return cleared(levels[index - 1].id);
}

export function worldName(number: number): string {
  return worlds.find((world) => world.number === number)?.name ?? "";
}
