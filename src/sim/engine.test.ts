import { describe, expect, it } from "vitest";
import { RUN_SECONDS, explainCause, simulate as run, type SimOptions } from "./engine";
import type { SimEvent, WebSpec } from "./level";
import { PART_KINDS, emptyBuild, type Build } from "./parts";

const build = (parts: Partial<Build>): Build => ({ ...emptyBuild(), ...parts });

/** A small test level: traffic, free starting parts and launch events. */
interface TestLevel {
  traffic: Omit<WebSpec, "p95Ms">;
  goal: { p95Ms: number };
  start: Partial<Build>;
  events: SimEvent[];
}

const base: TestLevel = {
  traffic: { rps: 2000, staticShare: 0.6, readShare: 0.9, cacheHitRate: 0.8, distanceMs: 40 },
  goal: { p95Ms: 200 },
  start: { server: 1 },
  events: [],
};
const level = (changes: Partial<TestLevel>): TestLevel => ({ ...base, ...changes });

/** Run the level's starting parts plus what was bought, with the level's events unless told otherwise. */
function simulate(test: TestLevel, bought: Build, options: SimOptions = {}) {
  const built = emptyBuild();
  for (const kind of PART_KINDS) built[kind] = (test.start[kind] ?? 0) + bought[kind];
  return run({ ...test.traffic, p95Ms: test.goal.p95Ms }, built, { events: options.events ?? test.events, mod: options.mod });
}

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

describe("explainCause", () => {
  it("says what broke in a sentence", () => {
    expect(explainCause({ kind: "app", load: 2500, capacity: 2000, abuse: 0 })).toBe("Servers overloaded: 2,500 requests a second for 2,000 of capacity.");
    expect(explainCause({ kind: "app", load: 5000, capacity: 4000, abuse: 2000 })).toContain("2,000 of them are abusive");
    expect(explainCause({ kind: "hot-row", load: 900, capacity: 200 })).toContain("same locked row");
    expect(explainCause({ kind: "slow", p95: 300, goal: 200, part: "db" })).toContain("The database is close to full.");
    expect(explainCause({ kind: "no-lb", servers: 4 })).toContain("no load balancer");
  });
});

describe("simulate: the request path", () => {
  const web = level({ traffic: { rps: 4000, staticShare: 0, readShare: 0.9, cacheHitRate: 0.8, distanceMs: 40 }, start: {} });
  const fleet = { lb: 1, server: 5, cache: 1, replica: 1 };

  it("sends a dead load balancer's users nowhere until DNS failover stops handing out its address", () => {
    const kill: SimEvent = { at: 10, kind: "kill", part: "lb", label: "lb died" };
    const two = simulate(web, build({ ...fleet, lb: 2 }), { events: [kill] });
    expect(two.passed).toBe(false);
    expect(two.cause).toEqual({ kind: "front-dead", share: 0.5 });
    expect(explainCause(two.cause!)).toBe("A front door died and DNS still sends 50% of users to its address.");
    expect(simulate(web, build({ ...fleet, lb: 2, dns: 1 }), { events: [kill] }).passed).toBe(true);
  });

  it("runs out of database connections past six servers unless a pooler shares them", () => {
    const busy = level({ ...web, traffic: { ...web.traffic, rps: 6500 } });
    const many = simulate(busy, build({ ...fleet, server: 8 }));
    expect(many.cause).toEqual({ kind: "db-conns", servers: 8, connections: 400, limit: 300 });
    expect(many.ticks[0].meters.app).toBe("6,500 / 8,000 req/s · 400 / 300 conns");
    expect(simulate(busy, build({ ...fleet, server: 8, pooler: 1 })).passed).toBe(true);
  });

  it("lets slow clients tie up servers unless a reverse proxy buffers them", () => {
    const phones = level({ ...web, traffic: { ...web.traffic, slowShare: 0.3 } });
    const plain = simulate(phones, build(fleet));
    expect(plain.cause).toEqual({ kind: "slow-clients", load: 4000, work: 7600, capacity: 5000 });
    expect(simulate(phones, build({ ...fleet, proxy: 1 })).passed).toBe(true);
  });

  it("fills the front door: a reverse proxy passes 10,000 requests a second", () => {
    const big = level({ ...web, traffic: { ...web.traffic, rps: 12000 } });
    const result = simulate(big, build({ proxy: 1, server: 14, cache: 1, replica: 3, pooler: 1 }));
    expect(result.cause).toMatchObject({ kind: "entry", capacity: 10000, proxy: true });
  });

  it("stampedes the database when the cache restarts, unless misses are coalesced", () => {
    const flush: SimEvent = { at: 8, kind: "flush", label: "cache restarted" };
    const cold = simulate(web, build(fleet), { events: [flush] });
    expect(cold.passed).toBe(false);
    expect(cold.cause).toMatchObject({ kind: "db-reads", cold: true });
    expect(simulate(web, build(fleet), { events: [flush], mod: { coalesce: true } }).passed).toBe(true);
  });

  it("adds write capacity with shards, and a database type can change it", () => {
    const writes = level({ ...web, traffic: { ...web.traffic, readShare: 0.6 } });
    expect(simulate(writes, build(fleet)).cause).toMatchObject({ kind: "db-writes", capacity: 1000 });
    expect(simulate(writes, build({ ...fleet, shard: 1 })).passed).toBe(true);
    expect(simulate(writes, build(fleet), { mod: { primaryQps: 3000 } }).passed).toBe(true);
  });
});
