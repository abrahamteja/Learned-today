import { describe, expect, it } from "vitest";
import { buildCost, simulate } from "@/sim/engine";
import { PARTS, emptyBuild, type Build } from "@/sim/parts";
import { getLevel, isUnlocked, levels, nextLevel, worlds } from "./index";

const build = (parts: Partial<Build>): Build => ({ ...emptyBuild(), ...parts });

// One intended solution per level: it must hold and fit the budget. Kept here, not in the game.
const solutions: Record<string, Partial<Build>> = {
  "1-1": { lb: 1, server: 3 },
  "1-2": { cache: 1 },
  "1-3": { cdn: 1, server: 1 },
  "1-4": { replica: 3 },
  "1-5": { cdn: 1, server: 6, cache: 1, replica: 1, queue: 1 },
};

// What a level is about: leaving it out must fail.
const essential: Record<string, Partial<Build>> = {
  "1-1": { server: 3 },
  "1-2": { server: 1 },
  "1-3": { server: 1 },
  "1-4": { replica: 2 },
  "1-5": { cdn: 1, server: 6, cache: 1, replica: 1 },
};

describe("worlds", () => {
  it("has six worlds, numbered in order", () => {
    expect(worlds.map((w) => w.number)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("gives every level a unique id that matches its world and number", () => {
    expect(new Set(levels.map((l) => l.id)).size).toBe(levels.length);
    for (const level of levels) expect(level.id).toBe(`${level.world}-${level.number}`);
  });

  it("ends world 1 with a boss", () => {
    expect(worlds[0].levels.at(-1)?.boss).toBe(true);
  });

  for (const level of levels) {
    describe(level.id, () => {
      it("can be beaten on budget", () => {
        const solution = build(solutions[level.id]);
        for (const kind of Object.keys(solutions[level.id]) as (keyof Build)[]) expect(level.palette).toContain(kind);
        const result = simulate(level, solution);
        expect(result.passed).toBe(true);
        expect(buildCost(solution)).toBeLessThanOrEqual(level.goal.budget);
      });

      it("fails as it starts and without its key idea", () => {
        expect(simulate(level, emptyBuild()).passed).toBe(false);
        expect(simulate(level, build(essential[level.id])).passed).toBe(false);
      });

      it("has a surprise and one right answer that's explained", () => {
        expect(level.events.length).toBeGreaterThan(0);
        expect(level.question.options.filter((o) => o.correct)).toHaveLength(1);
        for (const option of level.question.options) expect(option.why.length).toBeGreaterThan(10);
      });

      it("keeps its text short enough for a phone", () => {
        expect(level.brief.length).toBeLessThanOrEqual(100);
        expect(level.takeaway.length).toBeLessThanOrEqual(110);
        for (const kind of level.palette) expect(PARTS[kind].blurb.length).toBeLessThanOrEqual(45);
      });
    });
  }

  it("opens levels one at a time", () => {
    const cleared = new Set(["1-1"]);
    expect(isUnlocked("1-1", () => false)).toBe(true);
    expect(isUnlocked("1-2", (id) => cleared.has(id))).toBe(true);
    expect(isUnlocked("1-3", (id) => cleared.has(id))).toBe(false);
    expect(nextLevel("1-1")?.id).toBe("1-2");
    expect(nextLevel("1-5")).toBeUndefined();
    expect(getLevel("9-9")).toBeUndefined();
  });
});
