import { describe, expect, it } from "vitest";
import { boardCost, budgetFor, kitFor, runWave, trayFor } from "@/game/play";
import type { Board } from "@/game/types";
import { getLevel, isUnlocked, levels, nextLevel, worlds } from "./index";

// The leanest build for every level: parts bought on top of the start, with the right answer in
// every socket. It must hold every wave, cost exactly the level's par, and need every part it buys.
const leanest: Record<string, Record<string, number>> = {
  "1-1": { server: 3, cache: 1, replica: 1 },
  "1-2": { limiter: 1, server: 2 },
  "1-3": { server: 5, pooler: 1, cache: 1 },
  "1-4": { cdn: 1, proxy: 1, server: 1, replica: 1 },
  "1-5": { dns: 1, cdn: 1, lb: 1, server: 4, cache: 1, replica: 1, queue: 1 },
  "2-1": { staging: 1 },
  "2-2": {},
  "2-3": { warm: 1 },
  "2-4": { health: 1, rollback: 1 },
  "2-5": { warm: 1, health: 1, alerts: 1 },
  "3-1": { worker: 5 },
  "3-2": { kafka: 1, partition: 3 },
  "3-3": { lake: 1 },
  "3-4": { registry: 1 },
  "3-5": { batch: 1, airflow: 1, worker: 1, partition: 1 },
  "4-1": { replica: 1 },
  "4-2": { monitor: 1, rollback: 1 },
  "4-3": { replica: 5 },
  "4-4": { monitor: 1, pipeline: 1 },
  "4-5": { replica: 3, monitor: 1, pipeline: 1 },
  "5-1": { llm: 1 },
  "5-2": { llm: 2 },
  "5-3": { llm: 1 },
  "5-4": { evals: 1, rollback: 1 },
  "5-5": { llm: 1, evals: 1, rollback: 1 },
  "6-1": { server: 1 },
  "6-2": { waf: 1 },
  "6-3": { server: 1 },
  "6-4": { fido: 1 },
  "6-5": { waf: 1, server: 1, fido: 1 },
};

const rightChoices = (id: string) =>
  Object.fromEntries(getLevel(id)!.slots.map((slot) => [slot.id, slot.options.find((option) => option.correct)!.id]));
const solutions: Record<string, Board> = Object.fromEntries(
  Object.entries(leanest).map(([id, bought]) => [id, { bought, choices: rightChoices(id) }]),
);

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

      it("costs exactly par at its leanest, with room for mistakes but not for guessing", () => {
        expect(boardCost(level, solution, level.waves.length - 1)).toBe(level.par);
        expect(level.budget).toBeGreaterThan(level.par);
        expect(level.budget).toBeLessThanOrEqual(Math.ceil((level.par * 1.25) / 10) * 10);
        expect(budgetFor(level, true)).toBeGreaterThanOrEqual(level.par);
        expect(budgetFor(level, true)).toBeLessThanOrEqual(level.budget);
      });

      it("can be beaten on budget", () => {
        expect(boardCost(level, solution, level.waves.length - 1)).toBeLessThanOrEqual(level.budget);
        level.waves.forEach((_, wave) => {
          const run = runWave(level, solution, wave);
          expect(run.passed, `wave ${wave + 1}: ${run.cause}`).toBe(true);
        });
      });

      it("needs every part of its leanest build", () => {
        for (const part of Object.keys(solution.bought)) {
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
