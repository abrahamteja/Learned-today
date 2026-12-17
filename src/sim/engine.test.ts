import { describe, expect, it } from "vitest";
import type { BuildLevel } from "./level";
import { RUN_SECONDS, buildCost, explainCause, scoreBuild, simulate } from "./engine";
import { emptyBuild, type Build } from "./parts";

const build = (parts: Partial<Build>): Build => ({ ...emptyBuild(), ...parts });

const base: BuildLevel = {
  id: "t-1",
  world: 0,
  number: 1,
  title: "Test",
  brief: "",
  teaches: "",
  traffic: { rps: 2000, staticShare: 0.6, readShare: 0.9, cacheHitRate: 0.8, distanceMs: 40 },
  goal: { p95Ms: 200, budget: 300 },
  start: { server: 1 },
  palette: ["lb", "server", "cache", "cdn", "replica", "queue"],
  events: [],
  question: { prompt: "", options: [{ text: "a", correct: true, why: "" }] },
  takeaway: "",
};
const level = (changes: Partial<BuildLevel>): BuildLevel => ({ ...base, ...changes });

describe("simulate", () => {
  it("runs for a fixed number of seconds", () => {
    expect(simulate(base, build({ lb: 1, server: 2 })).ticks).toHaveLength(RUN_SECONDS);
  });

  it("overloads one server and names the bottleneck", () => {
    const result = simulate(base, emptyBuild());
    expect(result.passed).toBe(false);
    expect(result.failedAt).toBe(0);
    expect(result.cause).toEqual({ kind: "app", load: 2000, capacity: 1000 });
  });

  it("sends all traffic to one box when there's no load balancer", () => {
    const result = simulate(base, build({ server: 2 }));
    expect(result.cause).toEqual({ kind: "no-lb", servers: 3 });
    expect(simulate(base, build({ lb: 1, server: 2 })).passed).toBe(true);
  });

  it("lets a CDN take static traffic off the servers", () => {
    expect(simulate(base, build({ cdn: 1 })).passed).toBe(true);
  });

  it("routes around a dead server only behind a load balancer", () => {
    const killer = level({ start: { server: 1 }, events: [{ at: 10, kind: "kill", part: "server", label: "boom" }], traffic: { ...base.traffic, rps: 800 } });
    const alone = simulate(killer, emptyBuild());
    expect(alone.failedAt).toBe(10);
    expect(alone.cause).toEqual({ kind: "servers-down" });
    expect(alone.ticks[10].event).toBe("boom");
    const balanced = simulate(killer, build({ lb: 1, server: 1 }));
    expect(balanced.passed).toBe(true);
    expect(balanced.ticks[10].alive.server).toBe(1);
  });

  it("spikes traffic for a window", () => {
    const spiky = level({ events: [{ at: 5, kind: "spike", factor: 3, until: 8, label: "x3" }] });
    const ticks = simulate(spiky, build({ lb: 1, server: 9 })).ticks;
    expect([ticks[4].rps, ticks[5].rps, ticks[7].rps, ticks[8].rps]).toEqual([2000, 6000, 6000, 2000]);
  });

  it("needs a cache or replicas when reads swamp the database", () => {
    const readHeavy = level({ traffic: { ...base.traffic, staticShare: 0, rps: 3000 } });
    const plain = simulate(readHeavy, build({ lb: 1, server: 4 }));
    expect(plain.cause?.kind).toBe("db-reads");
    expect(simulate(readHeavy, build({ lb: 1, server: 4, cache: 1 })).passed).toBe(true);
    expect(simulate(readHeavy, build({ lb: 1, server: 4, replica: 3 })).passed).toBe(true);
  });

  it("fails writes past the primary unless a queue absorbs them", () => {
    const writeHeavy = level({ traffic: { ...base.traffic, staticShare: 0, readShare: 0.4, rps: 2000 } });
    expect(simulate(writeHeavy, build({ lb: 1, server: 2 })).cause?.kind).toBe("db-writes");
    const queued = simulate(writeHeavy, build({ lb: 1, server: 2, queue: 1, replica: 1 }));
    expect(queued.passed).toBe(true);
    expect(queued.ticks.at(-1)!.backlog).toBeGreaterThan(0);
  });

  it("is too slow when users are far and nothing helps", () => {
    const far = level({ traffic: { ...base.traffic, distanceMs: 300 } });
    const result = simulate(far, build({ lb: 1, server: 2 }));
    expect(result.cause).toMatchObject({ kind: "slow", part: "network" });
  });

  it("counts cost and budget", () => {
    const result = simulate(base, build({ lb: 1, server: 3 }));
    expect(result.cost).toBe(350);
    expect(result.underBudget).toBe(false);
    expect(buildCost(build({ cdn: 1, cache: 1 }))).toBe(140);
  });
});

describe("scoreBuild", () => {
  const passed = simulate(base, build({ lb: 1, server: 2 }));
  it("gives a star each for holding, budget and the question", () => {
    expect(scoreBuild(passed, true)).toEqual({ total: 100, stars: 3, resolved: 30 });
    expect(scoreBuild(passed, false)).toEqual({ total: 75, stars: 2, resolved: 30 });
    expect(scoreBuild(simulate(base, build({ lb: 1, server: 3 })), true)).toEqual({ total: 75, stars: 2, resolved: 30 });
  });
  it("gives nothing for a system that went down", () => {
    expect(scoreBuild(simulate(base, emptyBuild()), true)).toEqual({ total: 0, stars: 0, resolved: 0 });
  });
});

describe("explainCause", () => {
  it("says what broke in a sentence", () => {
    expect(explainCause({ kind: "app", load: 2500, capacity: 2000 })).toBe("Servers overloaded: 2,500 requests a second for 2,000 of capacity.");
    expect(explainCause({ kind: "no-lb", servers: 4 })).toContain("no load balancer");
  });
});
