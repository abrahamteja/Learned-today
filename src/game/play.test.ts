import { describe, expect, it } from "vitest";
import { getLevel } from "@/content/worlds";
import { boardCost, emptySockets, goalsOf, openSlots, scoreLevel, trayFor } from "./play";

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
    expect(goalsOf(shortener)).toEqual(["p95 under 120 ms", "Hold 29 of 30 seconds", "$850 to spend"]);
    expect(goalsOf(getLevel("3-2")!)).toEqual(["99.9% of events arrive", "At most 20 s behind", "$300 to spend"]);
    expect(goalsOf(getLevel("4-1")!)).toEqual(["99% of answers right", "$200 to spend"]);
    expect(goalsOf(getLevel("5-4")!)).toEqual(["98% of answers right", "$150 to spend"]);
    expect(goalsOf(getLevel("6-1")!)).toEqual(["99% of requests succeed", "No breaches", "$150 to spend"]);
  });
});

describe("scoreLevel", () => {
  it("gives full marks for first-try waves and a perfect quiz", () => {
    expect(scoreLevel({ waveTries: [1, 1], quizRight: 3, quizTotal: 3 })).toMatchObject({ total: 100, stars: 3, resolved: 30 });
  });

  it("costs points for retries and missed questions", () => {
    expect(scoreLevel({ waveTries: [1, 2], quizRight: 3, quizTotal: 3 }).total).toBe(91);
    expect(scoreLevel({ waveTries: [3, 2, 1], quizRight: 2, quizTotal: 3 })).toMatchObject({ total: 71, stars: 2 });
    expect(scoreLevel({ waveTries: [4, 4], quizRight: 2, quizTotal: 3 })).toMatchObject({ total: 57, stars: 1 });
  });
});
