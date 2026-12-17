import { describe, expect, it } from "vitest";
import { boardCost, kitFor, runWave, trayFor } from "@/game/play";
import type { Board } from "@/game/types";
import { getLevel, isUnlocked, levels, nextLevel, worlds } from "./index";

// One intended solution per level: it must hold every wave and fit the budget. Kept here, not in the game.
const solutions: Record<string, Board> = {
  "1-1": { bought: { server: 4, cache: 1, replica: 1 }, choices: { design: "id-blocks" } },
  "1-2": { bought: { limiter: 1, server: 2 }, choices: { design: "redis-buckets" } },
  "1-3": { bought: { server: 3, cache: 1, replica: 1 }, choices: { design: "hybrid" } },
  "1-4": { bought: { cdn: 1, server: 2, replica: 1 }, choices: { design: "primary-after-write" } },
  "1-5": { bought: { cdn: 1, server: 6, cache: 1, replica: 1, queue: 1 }, choices: { design: "atomic-queue" } },
  "2-1": { bought: { staging: 1 }, choices: { tests: "gate" } },
  "2-2": { bought: {}, choices: { release: "canary" } },
  "2-3": { bought: { warm: 1 }, choices: { scale: "requests" } },
  "2-4": { bought: { health: 1, rollback: 1 }, choices: { alerts: "errors" } },
  "2-5": { bought: { warm: 1, health: 1, alerts: 1 }, choices: { release: "canary", scale: "requests", tests: "gate" } },
  "3-1": { bought: { worker: 5 }, choices: { process: "micro" } },
  "3-2": { bought: { kafka: 1, partition: 3 }, choices: { offsets: "upsert" } },
  "3-3": { bought: { lake: 1 }, choices: { layout: "columnar" } },
  "3-4": { bought: { registry: 1 }, choices: { badrows: "dlq" } },
  "3-5": { bought: { batch: 1, airflow: 1, worker: 1, partition: 1 }, choices: { backfill: "separate" } },
  "4-1": { bought: { replica: 1 }, choices: { features: "store" } },
  "4-2": { bought: { monitor: 1, rollback: 1 }, choices: { versions: "registry" } },
  "4-3": { bought: { replica: 4 }, choices: { serving: "batching" } },
  "4-4": { bought: { monitor: 1, pipeline: 1 }, choices: { retrain: "alert" } },
  "4-5": { bought: { replica: 3, monitor: 1, pipeline: 1 }, choices: { release: "shadow", serving: "batching", retrain: "alert" } },
  "5-1": { bought: { llm: 1 }, choices: { retrieval: "hybrid" } },
  "5-2": { bought: { llm: 2 }, choices: { failover: "failover" } },
  "5-3": { bought: { llm: 1 }, choices: { cache: "semantic" } },
  "5-4": { bought: { evals: 1, rollback: 1 }, choices: { evals: "golden" } },
  "5-5": { bought: { llm: 1, evals: 1, rollback: 1 }, choices: { retrieval: "hybrid", cache: "semantic", failover: "failover", evals: "golden" } },
  "6-1": { bought: { server: 1 }, choices: { secrets: "manager" } },
  "6-2": { bought: { waf: 1 }, choices: { queries: "params" } },
  "6-3": { bought: { server: 1 }, choices: { keys: "hsm" } },
  "6-4": { bought: { fido: 1 }, choices: { network: "zero" } },
  "6-5": { bought: { waf: 1, server: 1, fido: 1 }, choices: { secrets: "manager", queries: "params", network: "zero" } },
};

// What each level is about: taking one of these off the solution must break a wave.
const essential: Record<string, string[]> = {
  "1-1": ["server", "cache", "replica"],
  "1-2": ["limiter", "server"],
  "1-3": ["server", "cache"],
  "1-4": ["cdn", "replica"],
  "1-5": ["cdn", "cache", "replica", "queue"],
  "2-1": ["staging"],
  "2-2": [],
  "2-3": ["warm"],
  "2-4": ["health", "rollback"],
  "2-5": ["warm", "health", "alerts"],
  "3-1": ["worker"],
  "3-2": ["kafka", "partition"],
  "3-3": ["lake"],
  "3-4": ["registry"],
  "3-5": ["batch", "airflow", "worker", "partition"],
  "4-1": ["replica"],
  "4-2": ["monitor", "rollback"],
  "4-3": ["replica"],
  "4-4": ["monitor", "pipeline"],
  "4-5": ["replica", "monitor", "pipeline"],
  "5-1": ["llm"],
  "5-2": ["llm"],
  "5-3": ["llm"],
  "5-4": ["evals", "rollback"],
  "5-5": ["llm", "evals", "rollback"],
  "6-1": ["server"],
  "6-2": ["waf"],
  "6-3": ["server"],
  "6-4": ["fido"],
  "6-5": ["waf", "server", "fido"],
};

const holdsAll = (id: string, board: Board) => {
  const level = getLevel(id)!;
  return level.waves.every((_, wave) => runWave(level, board, wave).passed);
};

describe("worlds", () => {
  it("has six worlds, numbered in order, all playable", () => {
    expect(worlds.map((w) => w.number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(worlds.map((w) => w.levels.length)).toEqual([5, 5, 5, 5, 5, 5]);
    for (const world of worlds) {
      expect(world.coming).toEqual([]);
      expect(world.levels.at(-1)?.boss).toBe(true);
    }
  });

  it("gives every level a unique id that matches its world and number", () => {
    expect(new Set(levels.map((l) => l.id)).size).toBe(levels.length);
    for (const level of levels) expect(level.id).toBe(`${level.world}-${level.number}`);
  });

  it("has a solution for every level", () => {
    expect(Object.keys(solutions).sort()).toEqual(levels.map((l) => l.id).sort());
  });

  for (const level of levels) {
    describe(`${level.id} ${level.title}`, () => {
      const solution = solutions[level.id];
      const kit = kitFor(level);

      it("only uses parts and sockets that exist", () => {
        for (const id of [...Object.keys(level.start), ...trayFor(level, level.waves.length - 1)]) expect(kit.parts[id], id).toBeDefined();
        for (const slot of level.slots) expect(kit.tiers.some((t) => t.id === slot.tier), slot.tier).toBe(true);
        const opened = level.waves.flatMap((w) => w.opens ?? []);
        expect(opened.sort()).toEqual(level.slots.map((s) => s.id).sort());
      });

      it("can be beaten on budget", () => {
        expect(boardCost(level, solution, level.waves.length - 1)).toBeLessThanOrEqual(level.budget);
        level.waves.forEach((_, wave) => {
          const run = runWave(level, solution, wave);
          expect(run.passed, `wave ${wave + 1}: ${run.cause}`).toBe(true);
        });
      });

      it("needs what it teaches", () => {
        for (const part of essential[level.id]) {
          const without = { ...solution, bought: { ...solution.bought, [part]: (solution.bought[part] ?? 0) - 1 } };
          expect(holdsAll(level.id, without), `without one ${part}`).toBe(false);
        }
      });

      it("holds only with the right design choices", () => {
        for (const slot of level.slots) {
          expect(slot.options.filter((o) => o.correct)).toHaveLength(1);
          for (const option of slot.options) {
            const board = { ...solution, choices: { ...solution.choices, [slot.id]: option.id } };
            expect(holdsAll(level.id, board), `${slot.id} = ${option.id}`).toBe(Boolean(option.correct));
          }
          if (slot.optional) {
            const rest = Object.fromEntries(Object.entries(solution.choices).filter(([id]) => id !== slot.id));
            expect(holdsAll(level.id, { ...solution, choices: rest }), `${slot.id} empty`).toBe(false);
          }
        }
      });

      it("ends with a quiz that has one right answer per question", () => {
        expect(level.quiz.length).toBe(3);
        for (const question of level.quiz) {
          expect(question.options.filter((o) => o.correct), question.prompt).toHaveLength(1);
          expect(question.options.length).toBeGreaterThanOrEqual(3);
          expect(question.why.length).toBeGreaterThan(0);
        }
      });

      it("keeps its text short enough for a phone", () => {
        expect(level.brief.length).toBeLessThanOrEqual(110);
        expect(level.prompt.length).toBeLessThanOrEqual(110);
        expect(level.takeaway.length).toBeLessThanOrEqual(170);
        for (const fact of level.facts) expect(fact.length, fact).toBeLessThanOrEqual(70);
        for (const id of trayFor(level, level.waves.length - 1)) expect(kit.parts[id].blurb.length, id).toBeLessThanOrEqual(80);
        for (const slot of level.slots) for (const option of slot.options) expect(option.name.length, option.name).toBeLessThanOrEqual(22);
        for (const wave of level.waves) expect(wave.brief.length, wave.title).toBeLessThanOrEqual(130);
      });
    });
  }

  it("makes the boss's queue matter in the twist", () => {
    const board = solutions["1-5"];
    expect(holdsAll("1-5", { ...board, bought: { ...board.bought, queue: 0 } })).toBe(false);
  });

  it("opens the first level of every world, then the rest one at a time", () => {
    const cleared = new Set(["1-1"]);
    for (const world of worlds) expect(isUnlocked(`${world.number}-1`, () => false), `${world.number}-1`).toBe(true);
    expect(isUnlocked("1-2", (id) => cleared.has(id))).toBe(true);
    expect(isUnlocked("1-3", (id) => cleared.has(id))).toBe(false);
    expect(isUnlocked("2-2", () => false)).toBe(false);
    expect(isUnlocked("2-2", (id) => id === "2-1")).toBe(true);
    expect(isUnlocked("9-1", () => true)).toBe(false);
    expect(nextLevel("1-5")?.id).toBe("2-1");
    expect(nextLevel("3-5")?.id).toBe("4-1");
    expect(nextLevel("4-5")?.id).toBe("5-1");
    expect(nextLevel("5-5")?.id).toBe("6-1");
    expect(nextLevel("6-5")).toBeUndefined();
    expect(getLevel("9-9")).toBeUndefined();
  });
});
