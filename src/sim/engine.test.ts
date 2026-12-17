import { describe, expect, it } from "vitest";
import type { BuildLevel } from "./level";
import { RUN_SECONDS, buildCost, explainCause, scoreInterview, simulate, type InterviewMarks } from "./engine";
import { emptyBuild, type Build } from "./parts";

const build = (parts: Partial<Build>): Build => ({ ...emptyBuild(), ...parts });

const base: BuildLevel = {
  id: "t-1",
  world: 0,
  number: 1,
  title: "Test",
  prompt: "",
  brief: "",
  teaches: "",
  clarify: { pick: 1, questions: [] },
  facts: [],
  estimates: [],
  traffic: { rps: 2000, staticShare: 0.6, readShare: 0.9, cacheHitRate: 0.8, distanceMs: 40 },
  goal: { p95Ms: 200, budget: 300 },
  start: { server: 1 },
  palette: ["lb", "limiter", "server", "cache", "cdn", "replica", "queue"],
  events: [],
  deepDive: { twist: "", question: "", events: [], options: [] },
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
    expect(result.cause).toEqual({ kind: "app", load: 2000, capacity: 1000, abuse: 0 });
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

  it("fails a write burst past the primary unless a queue absorbs it", () => {
    const bursty = level({
      traffic: { ...base.traffic, staticShare: 0, rps: 1000 },
      events: [{ at: 5, kind: "burst", writes: 1500, until: 10, label: "import" }],
    });
    expect(simulate(bursty, build({ lb: 1, server: 1, cache: 1 })).cause?.kind).toBe("db-writes");
    const queued = simulate(bursty, build({ lb: 1, server: 1, cache: 1, queue: 1 }));
    expect(queued.passed).toBe(true);
    expect(queued.ticks[9].backlog).toBeGreaterThan(0);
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

describe("design decisions and twists", () => {
  const readHeavy = level({ traffic: { ...base.traffic, staticShare: 0, rps: 3000 } });
  const solid = build({ lb: 1, server: 4, cache: 1, replica: 1 });
  const burst = [{ at: 5, kind: "burst" as const, writes: 500, until: 15, label: "import" }];

  it("runs the twist's events instead of the level's", () => {
    const result = simulate(readHeavy, solid, { events: burst });
    expect(result.passed).toBe(true);
    expect(result.ticks[5].event).toBe("import");
  });

  it("multiplies writes by their cost", () => {
    expect(simulate(readHeavy, solid, { events: burst, mod: { writeCost: 3 } }).cause?.kind).toBe("db-writes");
  });

  it("caps writes on a hot row, even behind a queue", () => {
    expect(simulate(readHeavy, solid, { events: burst, mod: { writeCap: 200 } }).cause?.kind).toBe("hot-row");
    const queued = simulate(readHeavy, build({ lb: 1, server: 4, cache: 1, replica: 1, queue: 1 }), { events: burst, mod: { writeCap: 200 } });
    expect(queued.cause?.kind).toBe("hot-row");
  });

  it("lets a queue fall too far behind", () => {
    const flood = [{ at: 2, kind: "burst" as const, writes: 2000, until: 20, label: "flood" }];
    const result = simulate(readHeavy, build({ lb: 1, server: 4, cache: 1, replica: 1, queue: 1 }), { events: flood });
    expect(result.cause?.kind).toBe("backlog");
  });

  it("drowns the database when the cache stops helping", () => {
    expect(simulate(readHeavy, solid, { mod: { cacheHitRate: 0.1 } }).cause?.kind).toBe("db-reads");
  });

  it("overloads the primary when every read must go there", () => {
    const busy = simulate(readHeavy, build({ lb: 1, server: 4, replica: 3 }), { mod: { primaryReadShare: 1 } });
    expect(busy.cause).toMatchObject({ kind: "db-reads", primary: true });
  });

  it("fails on a correctness flaw from the first surprise on", () => {
    const result = simulate(readHeavy, solid, { events: burst, mod: { flaw: "Oversold." } });
    expect(result.failedAt).toBe(5);
    expect(result.cause).toEqual({ kind: "flaw", text: "Oversold." });
  });

  it("turns abusive traffic away only with a rate limiter", () => {
    const abused = level({ traffic: { ...base.traffic, staticShare: 0, rps: 4000, abuseShare: 0.5 } });
    expect(simulate(abused, build({ lb: 1, server: 2, cache: 1 })).cause).toMatchObject({ kind: "app", abuse: 2000 });
    const limited = simulate(abused, build({ lb: 1, server: 2, cache: 1, limiter: 1 }));
    expect(limited.passed).toBe(true);
    expect(limited.ticks[0].errorRate).toBe(0);
    expect(simulate(abused, build({ lb: 1, server: 2, cache: 1, limiter: 1 }), { mod: { abuseLeak: 0.8 } }).cause?.kind).toBe("app");
    expect(simulate(abused, build({ lb: 1, server: 2, cache: 1, limiter: 1 }), { mod: { limiterDbWrites: 1 } }).cause?.kind).toBe("db-writes");
  });

  it("spikes only the abusive share when told to", () => {
    const abused = level({ traffic: { ...base.traffic, rps: 1000, abuseShare: 0.5 }, events: [{ at: 0, kind: "spike", factor: 3, target: "abuse", label: "" }] });
    expect(simulate(abused, build({ lb: 1, server: 9 })).ticks[0].rps).toBe(2000);
  });
});

describe("scoreInterview", () => {
  const perfect: InterviewMarks = {
    clarifyUseful: 3,
    clarifyPick: 3,
    estimatesRight: 2,
    estimatesTotal: 2,
    held: true,
    underBudget: true,
    deepDive: "first",
    followUpRight: true,
  };

  it("scores each stage like an interviewer's scorecard", () => {
    const score = scoreInterview(perfect);
    expect(score.total).toBe(100);
    expect(score.stars).toBe(3);
    expect(score.resolved).toBe(30);
    expect(score.stages.map((s) => s.max)).toEqual([15, 20, 25, 25, 15]);
  });

  it("drops stars for weaker answers", () => {
    expect(scoreInterview({ ...perfect, clarifyUseful: 2, deepDive: "later" })).toMatchObject({ total: 85, stars: 2 });
    expect(scoreInterview({ ...perfect, clarifyUseful: 0, estimatesRight: 0, underBudget: false, deepDive: "wrong", followUpRight: false })).toMatchObject({
      total: 20,
      stars: 1,
    });
  });

  it("gives nothing when the design never held", () => {
    expect(scoreInterview({ ...perfect, held: false })).toMatchObject({ total: 0, stars: 0, resolved: 0 });
  });
});

describe("explainCause", () => {
  it("says what broke in a sentence", () => {
    expect(explainCause({ kind: "app", load: 2500, capacity: 2000, abuse: 0 })).toBe("Servers overloaded: 2,500 requests a second for 2,000 of capacity.");
    expect(explainCause({ kind: "app", load: 5000, capacity: 4000, abuse: 2000 })).toContain("2,000 of them are abusive");
    expect(explainCause({ kind: "hot-row", load: 900, capacity: 200 })).toContain("same locked row");
    expect(explainCause({ kind: "slow", p95: 300, goal: 200, part: "db" })).toContain("The database is close to full.");
    expect(explainCause({ kind: "no-lb", servers: 4 })).toContain("no load balancer");
  });
});
