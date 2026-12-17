import { describe, expect, it } from "vitest";
import { getLevel } from "@/content/worlds";
import { boardCost, budgetFor, emptySockets, goalsOf, leanPoints, openSlots, scoreLevel, trayFor } from "./play";

describe("play", () => {
  const shortener = getLevel("1-1")!;
  const boss = getLevel("2-5")!;

  it("opens sockets and tray parts wave by wave", () => {
    expect(openSlots(shortener, 0)).toEqual([]);
    expect(openSlots(shortener, 1)).toEqual(["design"]);
    expect(openSlots(boss, 1)).toEqual(["release", "scale", "tests"]);
    expect(trayFor(shortener, 1)).toEqual(shortener.palette);
  });

  it("counts parts bought and design choices plugged in, not free parts", () => {
    expect(boardCost(boss, { bought: { warm: 1 }, choices: { release: "canary", scale: "requests", tests: "gate" } }, 0)).toBe(180);
    expect(boardCost(boss, { bought: { warm: 1 }, choices: { release: "canary", scale: "requests", tests: "gate" } }, 1)).toBe(220);
  });

  it("asks for required sockets only", () => {
    expect(emptySockets(boss, { bought: {}, choices: {} }, 1)).toEqual(["release"]);
  });

  it("states the goals in a few words", () => {
    expect(goalsOf(shortener)).toEqual(["p95 under 130 ms", "Hold 29 of 30 seconds", "$690 to spend"]);
    expect(goalsOf(getLevel("3-2")!)).toEqual(["99.9% of events arrive", "At most 20 s behind", "$200 to spend"]);
    expect(goalsOf(getLevel("4-1")!)).toEqual(["99% of answers right", "$200 to spend"]);
    expect(goalsOf(getLevel("5-4")!)).toEqual(["98% of answers right", "$180 to spend"]);
    expect(goalsOf(getLevel("6-1")!)).toEqual(["99% of requests succeed", "No breaches", "$180 to spend"]);
  });

  it("gives Senior mode a budget of par plus 10%, rounded up to $10", () => {
    expect(shortener.par).toBe(550);
    expect(budgetFor(shortener)).toBe(690);
    expect(budgetFor(shortener, true)).toBe(610);
    expect(goalsOf(shortener, true)).toContain("$610 to spend");
  });
});

describe("scoreLevel", () => {
  const lean = { spent: 500, par: 500 };

  it("gives full marks for first-try waves, a build at par and a perfect quiz", () => {
    expect(scoreLevel({ waveTries: [1, 1], quizRight: 3, quizTotal: 3, ...lean })).toMatchObject({ total: 100, stars: 3, resolved: 30 });
  });

  it("costs points for retries, missed questions and spare parts", () => {
    expect(scoreLevel({ waveTries: [1, 2], quizRight: 3, quizTotal: 3, ...lean }).total).toBe(93);
    expect(scoreLevel({ waveTries: [3, 2, 1], quizRight: 2, quizTotal: 3, ...lean })).toMatchObject({ total: 77, stars: 2 });
    expect(scoreLevel({ waveTries: [4, 4], quizRight: 2, quizTotal: 3, ...lean })).toMatchObject({ total: 65, stars: 1 });
    // Every wave first try and a perfect quiz, but $150 of parts it didn't need: two stars, not three.
    expect(scoreLevel({ waveTries: [1, 1], quizRight: 3, quizTotal: 3, spent: 650, par: 500 })).toMatchObject({ total: 88, stars: 2 });
  });

  it("scores the build against par", () => {
    expect(leanPoints(500, 500)).toBe(20);
    expect(leanPoints(570, 500)).toBe(14);
    expect(leanPoints(640, 500)).toBe(8);
    expect(leanPoints(700, 500)).toBe(0);
    expect(scoreLevel({ waveTries: [1], quizRight: 3, quizTotal: 3, ...lean }).lines[1].note).toBe("$500, as lean as it gets");
    expect(scoreLevel({ waveTries: [1], quizRight: 3, quizTotal: 3, spent: 600, par: 500 }).lines[1].note).toBe("$600; the leanest build is $500");
  });
});
