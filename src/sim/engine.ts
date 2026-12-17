import type { BuildLevel, DesignMod, SimEvent } from "./level";
import {
  MAX_QUEUE_DELAY_S,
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
  | { kind: "app"; load: number; capacity: number; abuse: number }
  | { kind: "hot-row"; load: number; capacity: number }
  | { kind: "db-writes"; load: number; capacity: number }
  | { kind: "db-reads"; load: number; capacity: number; primary?: boolean }
  | { kind: "backlog"; waiting: number; delay: number }
  | { kind: "flaw"; text: string }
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

const active = (event: SimEvent, second: number) =>
  second >= event.at && (event.kind === "kill" || event.until === undefined || second < event.until);

/** Legitimate and abusive requests a second at this moment. */
function trafficAt(level: BuildLevel, events: SimEvent[], second: number): { legit: number; abuse: number; burst: number } {
  const abuseShare = level.traffic.abuseShare ?? 0;
  let legit = level.traffic.rps * (1 - abuseShare);
  let abuse = level.traffic.rps * abuseShare;
  let burst = 0;
  for (const event of events) {
    if (!active(event, second)) continue;
    if (event.kind === "spike") {
      abuse *= event.factor;
      if (event.target !== "abuse") legit *= event.factor;
    } else if (event.kind === "burst") {
      burst += event.writes;
    }
  }
  return { legit, abuse, burst };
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

export interface SimOptions {
  /** How the player's design decision changes the system. */
  mod?: DesignMod;
  /** Surprises to run instead of the level's own, such as the deep dive's twist. */
  events?: SimEvent[];
}

/** Play a build through the level's traffic and surprises, one second at a time. Pure. */
export function simulate(level: BuildLevel, bought: Build, options: SimOptions = {}): RunResult {
  const mod = options.mod ?? {};
  const events = options.events ?? level.events;
  const built = totalBuild(level, bought);
  const { staticShare, readShare, distanceMs } = level.traffic;
  const cacheHitRate = mod.cacheHitRate ?? level.traffic.cacheHitRate;
  const writeCost = mod.writeCost ?? 1;
  const writeCap = mod.writeCap ?? Infinity;
  const burstFactor = mod.burstFactor ?? 1;
  const primaryReadShare = mod.primaryReadShare ?? 0;
  const flawAt = mod.flaw ? Math.min(...events.map((event) => event.at), RUN_SECONDS) : RUN_SECONDS;
  const killed = emptyBuild();
  const ticks: Tick[] = [];
  let backlog = 0;

  for (let second = 0; second < RUN_SECONDS; second++) {
    const now = events.filter((event) => event.at === second);
    for (const event of now) if (event.kind === "kill" && built[event.part] - killed[event.part] > 0) killed[event.part]++;
    const alive = emptyBuild();
    for (const kind of PART_KINDS) alive[kind] = built[kind] - killed[kind];

    const traffic = trafficAt(level, events, second);
    const rps = traffic.legit + traffic.abuse;
    // A rate limiter turns abusive callers away at the door. Their 429s count as correct answers.
    const abusePassed = alive.limiter > 0 ? traffic.abuse * (mod.abuseLeak ?? 0) : traffic.abuse;
    const blocked = traffic.abuse - abusePassed;
    const arriving = traffic.legit + abusePassed;
    const staticRps = arriving * staticShare;
    const dynamicRps = arriving - staticRps;
    const origin = alive.cdn > 0 ? dynamicRps : arriving;

    // Without a load balancer, DNS sends everyone to one box, and the surprise always hits that box.
    const usable = alive.lb > 0 ? alive.server : killed.server > 0 ? 0 : Math.min(alive.server, 1);
    const appCapacity = usable * SERVER_RPS;
    const appServed = Math.min(origin, appCapacity);
    const appFail = origin - appServed;
    const appLoad = appCapacity === 0 ? (origin > 0 ? Infinity : 0) : origin / appCapacity;

    const servedShare = origin === 0 ? 0 : appServed / origin;
    const dynamicServed = dynamicRps * servedShare;
    const reads = dynamicServed * readShare;
    const limiterWrites = alive.limiter > 0 ? rps * (mod.limiterDbWrites ?? 0) : 0;
    const writes = (dynamicServed - reads + traffic.burst * burstFactor) * writeCost + limiterWrites;
    const cached = alive.cache > 0 ? reads * cacheHitRate : 0;
    const dbReads = reads - cached;

    // Writes: straight to the primary, or through the queue at a pace the primary can take.
    const applyLimit = Math.min(writeCap, alive.queue > 0 ? PRIMARY_QPS * QUEUE_DRAIN_SHARE : PRIMARY_QPS);
    let writesFail = 0;
    let applied: number;
    if (alive.queue > 0) {
      backlog += writes;
      applied = Math.min(backlog, applyLimit);
      backlog -= applied;
    } else {
      applied = Math.min(writes, applyLimit);
      writesFail = writes - applied;
    }
    const delay = backlog / Math.max(applyLimit, 1);
    const primaryFree = Math.max(0, PRIMARY_QPS - applied);

    // Reads: some must come from the primary (read-your-writes); the rest spread over everything.
    const primaryReads = dbReads * primaryReadShare;
    const otherReads = dbReads - primaryReads;
    const primaryReadsFail = Math.max(0, primaryReads - primaryFree);
    const sharedCapacity = Math.max(0, primaryFree - primaryReads) + alive.replica * REPLICA_QPS;
    const readsFail = primaryReadsFail + Math.max(0, otherReads - sharedCapacity);
    const readCapacity = primaryFree + alive.replica * REPLICA_QPS;
    const pool = PRIMARY_QPS + alive.replica * REPLICA_QPS;
    // Shared reads spread in proportion to the room each database has left.
    const primaryRoom = Math.max(0, primaryFree - primaryReads);
    const evenShare = sharedCapacity === 0 ? 0 : otherReads * (primaryRoom / sharedCapacity);
    const primaryLoad = (applied + primaryReads + evenShare) / PRIMARY_QPS;
    const dbLoad = Math.max((applied + dbReads) / pool, primaryLoad);

    const failed = appFail * (traffic.legit / Math.max(arriving, 1)) + writesFail + readsFail;
    const errorRate = rps === 0 ? 0 : Math.min(1, failed / (rps - blocked || 1));

    // p95: the slowest kind of request that still makes up at least 5% of traffic.
    const appTime = distanceMs + 15 + wait(appLoad);
    const dbTime = 5 + wait(dbLoad);
    const missShare = arriving === 0 ? 0 : (dbReads + (alive.queue > 0 ? 0 : writes)) / arriving;
    let p95 = alive.cdn > 0 ? 20 : appTime;
    if (dynamicRps / Math.max(arriving, 1) >= 0.05) p95 = Math.max(p95, appTime + (missShare >= 0.05 ? dbTime : 2));
    p95 = Math.round(p95);

    const floor = Math.max(rps - blocked, 1) * 0.01;
    let cause: Cause | undefined;
    if (appFail > floor) {
      if (alive.lb === 0 && built.server > 1) cause = { kind: "no-lb", servers: built.server };
      else if (usable === 0) cause = { kind: "servers-down" };
      else cause = { kind: "app", load: Math.round(origin), capacity: appCapacity, abuse: Math.round(abusePassed) };
    } else if (writesFail > floor || (alive.queue > 0 && delay > MAX_QUEUE_DELAY_S && writeCap < PRIMARY_QPS)) {
      cause =
        writeCap < PRIMARY_QPS
          ? { kind: "hot-row", load: Math.round(writes), capacity: writeCap }
          : { kind: "db-writes", load: Math.round(writes), capacity: PRIMARY_QPS };
    } else if (primaryReadsFail > floor) {
      cause = { kind: "db-reads", load: Math.round(primaryReads), capacity: Math.round(primaryFree), primary: true };
    } else if (readsFail > floor) {
      cause = { kind: "db-reads", load: Math.round(dbReads), capacity: Math.round(readCapacity) };
    } else if (delay > MAX_QUEUE_DELAY_S) {
      cause = { kind: "backlog", waiting: Math.round(backlog), delay: Math.round(delay) };
    } else if (mod.flaw && second >= flawAt) {
      cause = { kind: "flaw", text: mod.flaw };
    } else if (p95 > level.goal.p95Ms) {
      const part = wait(dbLoad) > 50 ? "db" : wait(appLoad) > 50 ? "app" : "network";
      cause = { kind: "slow", p95, goal: level.goal.p95Ms, part };
    }

    const present = (kind: PartKind) => alive[kind] > 0;
    const entryLoad = alive.lb > 0 || alive.limiter > 0 ? 0.2 : 0;
    ticks.push({
      second,
      rps: Math.round(rps),
      served: Math.round(rps - failed),
      errorRate,
      p95,
      ok: !cause,
      load: { edge: alive.cdn > 0 ? 0.2 : 0, entry: entryLoad, app: appLoad, cache: alive.cache > 0 ? 0.3 : 0, data: dbLoad },
      state: {
        edge: stateOf(alive.cdn > 0 ? 0.2 : 0, present("cdn")),
        entry: stateOf(entryLoad, present("lb") || present("limiter")),
        app: stateOf(appLoad, alive.server > 0),
        cache: stateOf(alive.cache > 0 ? 0.3 : 0, present("cache")),
        data: stateOf(dbLoad, true),
      },
      alive,
      backlog: Math.round(backlog),
      event: now.map((event) => event.label).filter(Boolean).join(" ") || undefined,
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

export type DeepDiveResult = "first" | "later" | "wrong";

export interface InterviewMarks {
  /** Useful questions picked in the clarify stage. */
  clarifyUseful: number;
  clarifyPick: number;
  estimatesRight: number;
  estimatesTotal: number;
  /** The design run held. Always true once a level is finished. */
  held: boolean;
  underBudget: boolean;
  /** Picked the right approach first, after a miss, or held with a weaker one. */
  deepDive: DeepDiveResult;
  followUpRight: boolean;
}

export interface StageScore {
  stage: "Clarify" | "Estimate" | "Design" | "Deep dive" | "Wrap-up";
  points: number;
  max: number;
}

export interface BuildScore {
  total: number;
  stars: number;
  /** 30 when the level was finished, kept so saved progress can tell a pass from a fail. */
  resolved: number;
  stages: StageScore[];
}

/** Score an interview out of 100, stage by stage, like an interviewer's scorecard. */
export function scoreInterview(marks: InterviewMarks): BuildScore {
  const stages: StageScore[] = [
    { stage: "Clarify", points: Math.round((15 * marks.clarifyUseful) / Math.max(marks.clarifyPick, 1)), max: 15 },
    { stage: "Estimate", points: Math.round((20 * marks.estimatesRight) / Math.max(marks.estimatesTotal, 1)), max: 20 },
    { stage: "Design", points: (marks.held ? 15 : 0) + (marks.held && marks.underBudget ? 10 : 0), max: 25 },
    { stage: "Deep dive", points: { first: 25, later: 15, wrong: 5 }[marks.deepDive], max: 25 },
    { stage: "Wrap-up", points: marks.followUpRight ? 15 : 0, max: 15 },
  ];
  if (!marks.held) return { total: 0, stars: 0, resolved: 0, stages };
  const total = stages.reduce((sum, stage) => sum + stage.points, 0);
  const stars = total >= 90 ? 3 : total >= 70 ? 2 : 1;
  return { total, stars, resolved: 30, stages };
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
      return cause.abuse > cause.load * 0.2
        ? `Servers overloaded: ${n(cause.load)} requests a second for ${n(cause.capacity)} of capacity, and ${n(cause.abuse)} of them are abusive.`
        : `Servers overloaded: ${n(cause.load)} requests a second for ${n(cause.capacity)} of capacity.`;
    case "hot-row":
      return `Every write waits on the same locked row: ${n(cause.load)} a second, but it only takes ${n(cause.capacity)}.`;
    case "backlog":
      return `Writes are piling up in the queue: ${n(cause.waiting)} waiting, ${cause.delay} seconds behind.`;
    case "flaw":
      return cause.text;
    case "db-writes":
      return `The database can't keep up with writes: ${n(cause.load)} a second for ${n(cause.capacity)}.`;
    case "db-reads":
      return cause.primary
        ? `The primary database can't keep up with reads: ${n(cause.load)} a second for ${n(cause.capacity)}, while the replicas sit idle.`
        : `The database can't keep up with reads: ${n(cause.load)} a second for ${n(cause.capacity)}.`;
    case "slow":
      return cause.part === "network"
        ? `Too slow for far-away users: ${cause.p95} ms, goal ${cause.goal} ms. The distance itself is the problem.`
        : `Too slow: ${cause.p95} ms, goal ${cause.goal} ms. ${cause.part === "db" ? "The database is" : "The servers are"} close to full.`;
  }
}
