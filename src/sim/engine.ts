import type { BuildLevel } from "./level";
import {
  PARTS,
  PART_KINDS,
  PRIMARY_QPS,
  QUEUE_DRAIN_SHARE,
  REPLICA_QPS,
  SERVER_RPS,
  emptyBuild,
  type Build,
  type PartKind,
  type Tier,
} from "./parts";

export const RUN_SECONDS = 30;

export type TierState = "idle" | "ok" | "hot" | "over" | "missing";

export type Cause =
  | { kind: "no-lb"; servers: number }
  | { kind: "servers-down" }
  | { kind: "app"; load: number; capacity: number }
  | { kind: "db-writes"; load: number; capacity: number }
  | { kind: "db-reads"; load: number; capacity: number }
  | { kind: "slow"; p95: number; goal: number; part: "network" | "app" | "db" };

export interface Tick {
  second: number;
  rps: number;
  served: number;
  errorRate: number;
  p95: number;
  ok: boolean;
  /** Utilization per tier, 0 to 1 or more. */
  load: Record<Tier, number>;
  state: Record<Tier, TierState>;
  alive: Build;
  backlog: number;
  event?: string;
  cause?: Cause;
}

export interface RunResult {
  ticks: Tick[];
  passed: boolean;
  /** The first thing that went wrong, if anything did. */
  cause?: Cause;
  failedAt?: number;
  cost: number;
  underBudget: boolean;
}

/** Everything on the board: the level's free parts plus what the player bought. */
export function totalBuild(level: BuildLevel, bought: Build): Build {
  const total = emptyBuild();
  for (const kind of PART_KINDS) total[kind] = (level.start[kind] ?? 0) + bought[kind];
  return total;
}

export function buildCost(bought: Build): number {
  return PART_KINDS.reduce((sum, kind) => sum + bought[kind] * PARTS[kind].cost, 0);
}

function rpsAt(level: BuildLevel, second: number): number {
  let factor = 1;
  for (const event of level.events) {
    if (event.kind === "spike" && second >= event.at && (event.until === undefined || second < event.until)) {
      factor *= event.factor;
    }
  }
  return level.traffic.rps * factor;
}

/** Queueing delay for a part at this utilization: flat when relaxed, steep near full. */
function wait(utilization: number): number {
  if (!Number.isFinite(utilization)) return 1000;
  if (utilization < 0.7) return 10;
  if (utilization < 1) return Math.min(400, 3 / (1 - utilization));
  return 500;
}

function stateOf(utilization: number, present: boolean): TierState {
  if (!present) return "missing";
  if (utilization === 0) return "idle";
  if (utilization > 1) return "over";
  if (utilization > 0.8) return "hot";
  return "ok";
}

/** Play a build through the level's traffic and surprises, one second at a time. Pure. */
export function simulate(level: BuildLevel, bought: Build): RunResult {
  const built = totalBuild(level, bought);
  const { staticShare, readShare, cacheHitRate, distanceMs } = level.traffic;
  const killed = emptyBuild();
  const ticks: Tick[] = [];
  let backlog = 0;

  for (let second = 0; second < RUN_SECONDS; second++) {
    const events = level.events.filter((event) => event.at === second);
    for (const event of events) if (event.kind === "kill" && built[event.part] - killed[event.part] > 0) killed[event.part]++;
    const alive = emptyBuild();
    for (const kind of PART_KINDS) alive[kind] = built[kind] - killed[kind];

    const rps = rpsAt(level, second);
    const staticRps = rps * staticShare;
    const dynamicRps = rps - staticRps;
    const origin = alive.cdn > 0 ? dynamicRps : rps;

    // Without a load balancer, DNS sends everyone to one box, and the surprise always hits that box.
    const usable = alive.lb > 0 ? alive.server : killed.server > 0 ? 0 : Math.min(alive.server, 1);
    const appCapacity = usable * SERVER_RPS;
    const appServed = Math.min(origin, appCapacity);
    const appFail = origin - appServed;
    const appLoad = appCapacity === 0 ? (origin > 0 ? Infinity : 0) : origin / appCapacity;

    const dynamicServed = origin === 0 ? 0 : dynamicRps * (appServed / origin);
    const reads = dynamicServed * readShare;
    const writes = dynamicServed - reads;
    const cached = alive.cache > 0 ? reads * cacheHitRate : 0;
    const dbReads = reads - cached;

    let writesFail = 0;
    let primaryFree: number;
    if (alive.queue > 0) {
      backlog += writes;
      const drained = Math.min(backlog, PRIMARY_QPS * QUEUE_DRAIN_SHARE);
      backlog -= drained;
      primaryFree = PRIMARY_QPS - drained;
    } else {
      writesFail = Math.max(0, writes - PRIMARY_QPS);
      primaryFree = Math.max(0, PRIMARY_QPS - writes);
    }
    const readCapacity = primaryFree + alive.replica * REPLICA_QPS;
    const readsFail = Math.max(0, dbReads - readCapacity);
    const directWrites = alive.queue > 0 ? PRIMARY_QPS - primaryFree : writes;
    const dbLoad = (directWrites + dbReads) / (PRIMARY_QPS + alive.replica * REPLICA_QPS);

    const failed = appFail + writesFail + readsFail;
    const errorRate = rps === 0 ? 0 : failed / rps;

    // p95: the slowest kind of request that still makes up at least 5% of traffic.
    const appTime = distanceMs + 15 + wait(appLoad);
    const dbTime = 5 + wait(dbLoad);
    const missShare = rps === 0 ? 0 : (dbReads + (alive.queue > 0 ? 0 : writes)) / rps;
    let p95 = alive.cdn > 0 ? 20 : appTime;
    if (dynamicRps / Math.max(rps, 1) >= 0.05) p95 = Math.max(p95, appTime + (missShare >= 0.05 ? dbTime : 2));
    p95 = Math.round(p95);

    let cause: Cause | undefined;
    if (appFail > rps * 0.01) {
      if (alive.lb === 0 && built.server > 1) cause = { kind: "no-lb", servers: built.server };
      else if (usable === 0) cause = { kind: "servers-down" };
      else cause = { kind: "app", load: Math.round(origin), capacity: appCapacity };
    } else if (writesFail > rps * 0.01) {
      cause = { kind: "db-writes", load: Math.round(writes), capacity: PRIMARY_QPS };
    } else if (readsFail > rps * 0.01) {
      cause = { kind: "db-reads", load: Math.round(dbReads), capacity: Math.round(readCapacity) };
    } else if (p95 > level.goal.p95Ms) {
      const part = wait(dbLoad) > 50 ? "db" : wait(appLoad) > 50 ? "app" : "network";
      cause = { kind: "slow", p95, goal: level.goal.p95Ms, part };
    }

    const present = (kind: PartKind) => alive[kind] > 0;
    ticks.push({
      second,
      rps: Math.round(rps),
      served: Math.round(rps - failed),
      errorRate,
      p95,
      ok: !cause,
      load: { edge: alive.cdn > 0 ? 0.2 : 0, entry: alive.lb > 0 ? 0.2 : 0, app: appLoad, cache: alive.cache > 0 ? 0.3 : 0, data: dbLoad },
      state: {
        edge: stateOf(alive.cdn > 0 ? 0.2 : 0, present("cdn")),
        entry: stateOf(alive.lb > 0 ? 0.2 : 0, present("lb")),
        app: stateOf(appLoad, alive.server > 0),
        cache: stateOf(alive.cache > 0 ? 0.3 : 0, present("cache")),
        data: stateOf(dbLoad, true),
      },
      alive,
      backlog: Math.round(backlog),
      event: events.map((event) => event.label).join(" ") || undefined,
      cause,
    });
  }

  const failedTick = ticks.find((tick) => !tick.ok);
  const okShare = ticks.filter((tick) => tick.ok).length / ticks.length;
  const cost = buildCost(bought);
  return {
    ticks,
    passed: okShare >= 0.95,
    cause: failedTick?.cause,
    failedAt: failedTick?.second,
    cost,
    underBudget: cost <= level.goal.budget,
  };
}

export interface BuildScore {
  total: number;
  stars: number;
  /** 30 when the system held, kept so saved progress can tell a pass from a fail. */
  resolved: number;
}

/** 50 for holding up, 25 for staying on budget, 25 for the interviewer's question. */
export function scoreBuild(result: RunResult, answeredRight: boolean): BuildScore {
  if (!result.passed) return { total: 0, stars: 0, resolved: 0 };
  const stars = 1 + (result.underBudget ? 1 : 0) + (answeredRight ? 1 : 0);
  return { total: 50 + (result.underBudget ? 25 : 0) + (answeredRight ? 25 : 0), stars, resolved: 30 };
}

const n = (value: number) => Math.round(value).toLocaleString("en-US");

/** What went wrong, in one plain sentence. */
export function explainCause(cause: Cause): string {
  switch (cause.kind) {
    case "no-lb":
      return `You have ${cause.servers} servers, but with no load balancer every user lands on the same one.`;
    case "servers-down":
      return "The only server users could reach went down, and nothing sent them anywhere else.";
    case "app":
      return `Servers overloaded: ${n(cause.load)} requests a second for ${n(cause.capacity)} of capacity.`;
    case "db-writes":
      return `The database can't keep up with writes: ${n(cause.load)} a second for ${n(cause.capacity)}.`;
    case "db-reads":
      return `The database can't keep up with reads: ${n(cause.load)} a second for ${n(cause.capacity)}.`;
    case "slow":
      return cause.part === "network"
        ? `Too slow for far-away users: ${cause.p95} ms, goal ${cause.goal} ms. The distance itself is the problem.`
        : `Too slow: ${cause.p95} ms, goal ${cause.goal} ms. The ${cause.part === "db" ? "database" : "servers"} are close to full.`;
  }
}
