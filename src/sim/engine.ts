import type { DesignMod, SimEvent, WebSpec } from "./level";
import {
  CACHE_WARMUP_S,
  CONNECTIONS_PER_SERVER,
  DB_CONNECTIONS,
  LB_RPS,
  MAX_QUEUE_DELAY_S,
  PROXY_RPS,
  SLOW_CLIENT_COST,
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

const n = (value: number) => Math.round(value).toLocaleString("en-US");

export type TierState = "idle" | "ok" | "hot" | "over" | "missing";

export type Cause =
  | { kind: "no-lb"; servers: number }
  | { kind: "servers-down" }
  | { kind: "app"; load: number; capacity: number; abuse: number }
  | { kind: "hot-row"; load: number; capacity: number }
  | { kind: "db-writes"; load: number; capacity: number }
  | { kind: "db-reads"; load: number; capacity: number; primary?: boolean; cold?: boolean }
  | { kind: "backlog"; waiting: number; delay: number }
  | { kind: "flaw"; text: string }
  | { kind: "slow"; p95: number; goal: number; part: "network" | "app" | "db" }
  | { kind: "entry"; load: number; capacity: number; proxy: boolean }
  | { kind: "front-dead"; share: number }
  | { kind: "db-conns"; servers: number; connections: number; limit: number }
  | { kind: "slow-clients"; load: number; work: number; capacity: number };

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
  /** What each tier is doing this second, in a few words with numbers. */
  meters: Record<Tier, string>;
  event?: string;
  cause?: Cause;
}

export interface RunResult {
  ticks: Tick[];
  passed: boolean;
  /** The first thing that went wrong, if anything did. */
  cause?: Cause;
  failedAt?: number;
}

const active = (event: SimEvent, second: number) =>
  second >= event.at && (event.kind === "kill" || event.kind === "flush" || event.until === undefined || second < event.until);

/** Legitimate and abusive requests a second at this moment. */
function trafficAt(spec: WebSpec, events: SimEvent[], second: number): { legit: number; abuse: number; burst: number } {
  const abuseShare = spec.abuseShare ?? 0;
  let legit = spec.rps * (1 - abuseShare);
  let abuse = spec.rps * abuseShare;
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
  /** Surprises during the run. */
  events?: SimEvent[];
}

/** Play everything on the board through the traffic and surprises, one second at a time. Pure. */
export function simulate(spec: WebSpec, built: Build, options: SimOptions = {}): RunResult {
  const mod = options.mod ?? {};
  const events = options.events ?? [];
  const { staticShare, readShare, distanceMs } = spec;
  const baseHitRate = mod.cacheHitRate ?? spec.cacheHitRate;
  const writeCost = mod.writeCost ?? 1;
  const writeCap = mod.writeCap ?? Infinity;
  const burstFactor = mod.burstFactor ?? 1;
  const primaryReadShare = mod.primaryReadShare ?? 0;
  const primaryQps = mod.primaryQps ?? PRIMARY_QPS;
  const replicaQps = mod.replicaQps ?? REPLICA_QPS;
  const slowShare = spec.slowShare ?? 0;
  const flawAt = mod.flaw ? Math.min(...events.map((event) => event.at), RUN_SECONDS) : RUN_SECONDS;
  const killed = emptyBuild();
  const ticks: Tick[] = [];
  let backlog = 0;
  let flushedAt = -Infinity;
  // When a front door dies: with DNS failover users stop getting its address within a second.
  let entryDiedAt = -Infinity;

  for (let second = 0; second < RUN_SECONDS; second++) {
    const now = events.filter((event) => event.at === second);
    for (const event of now) {
      if (event.kind === "kill" && built[event.part] - killed[event.part] > 0) {
        killed[event.part]++;
        if (event.part === "lb" || event.part === "proxy") entryDiedAt = second;
      }
      if (event.kind === "flush") flushedAt = second;
    }
    const alive = emptyBuild();
    for (const kind of PART_KINDS) alive[kind] = built[kind] - killed[kind];

    const traffic = trafficAt(spec, events, second);
    const rps = traffic.legit + traffic.abuse;
    // A rate limiter turns abusive callers away at the door. Their 429s count as correct answers.
    const abusePassed = alive.limiter > 0 ? traffic.abuse * (mod.abuseLeak ?? 0) : traffic.abuse;
    const blocked = traffic.abuse - abusePassed;
    const arriving = traffic.legit + abusePassed;
    const staticRps = arriving * staticShare;
    const dynamicRps = arriving - staticRps;
    const origin = alive.cdn > 0 ? dynamicRps : arriving;

    // The front door: L4 balancers and reverse proxies. Users whose DNS still points at a dead one get nothing.
    const entries = alive.lb + alive.proxy;
    const deadEntries = killed.lb + killed.proxy;
    const failoverDone = alive.dns > 0 && second > entryDiedAt;
    const strandedShare = deadEntries > 0 && entries > 0 && !failoverDone ? deadEntries / (entries + deadEntries) : 0;
    const entryCapacity = alive.lb * LB_RPS + (alive.lb > 0 ? 0 : alive.proxy * PROXY_RPS);
    const proxyCapacity = alive.proxy * PROXY_RPS;
    const reached = origin * (1 - strandedShare);
    const entryLimit = entries === 0 ? Infinity : Math.min(alive.lb > 0 ? entryCapacity : Infinity, alive.proxy > 0 ? proxyCapacity : Infinity);
    const entryFail = entries > 0 ? Math.max(0, reached - entryLimit) : 0;
    const toApp = reached - entryFail;
    const entryLoad = entries === 0 ? 0 : reached / entryLimit;

    // Without a front door, DNS sends everyone to one box, and the surprise always hits that box.
    const usable = entries > 0 ? alive.server : killed.server > 0 ? 0 : Math.min(alive.server, 1);
    // Slow clients hold a server's worker for the whole upload, unless a proxy buffers them first.
    const work = toApp * (1 + (alive.proxy > 0 ? 0 : slowShare * (SLOW_CLIENT_COST - 1)));
    const appCapacity = usable * SERVER_RPS;
    // Each server holds its own pool of database connections; a pooler multiplexes them.
    const shards = 1 + alive.shard;
    const connections = alive.pooler > 0 ? 0 : alive.server * CONNECTIONS_PER_SERVER;
    const connectionLimit = DB_CONNECTIONS * shards;
    const connShare = connections > connectionLimit ? connectionLimit / connections : 1;
    const appWorkServed = Math.min(work, appCapacity);
    const appServedShare = work === 0 ? 1 : (appWorkServed / work) * connShare;
    const appServed = toApp * appServedShare;
    const appFail = origin - appServed - entryFail;
    const appLoad = appCapacity === 0 ? (work > 0 ? Infinity : 0) : work / appCapacity;

    const servedShare = origin === 0 ? 0 : appServed / origin;
    const dynamicServed = dynamicRps * servedShare;
    const reads = dynamicServed * readShare;
    const limiterWrites = alive.limiter > 0 ? rps * (mod.limiterDbWrites ?? 0) : 0;
    const writes = (dynamicServed - reads + traffic.burst * burstFactor) * writeCost + limiterWrites;
    // A flushed cache starts empty and fills back up. Coalescing sends one miss per key, not one per request.
    const warm = Math.min(1, Math.max(0, (second - flushedAt) / CACHE_WARMUP_S));
    const hitRate = alive.cache > 0 ? baseHitRate * warm : 0;
    const coldMisses = alive.cache > 0 ? reads * (baseHitRate - hitRate) : 0;
    const cached = reads * hitRate;
    const dbReads = reads - cached - (mod.coalesce ? coldMisses * 0.9 : 0);

    // Writes: straight to the primaries, or through the queue at a pace they can take.
    const primaryTotal = primaryQps * shards;
    const applyLimit = Math.min(writeCap, alive.queue > 0 ? primaryTotal * QUEUE_DRAIN_SHARE : primaryTotal);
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
    const primaryFree = Math.max(0, primaryTotal - applied);

    // Reads: some must come from the primary (read-your-writes); the rest spread over everything.
    const primaryReads = dbReads * primaryReadShare;
    const otherReads = dbReads - primaryReads;
    const primaryReadsFail = Math.max(0, primaryReads - primaryFree);
    const sharedCapacity = Math.max(0, primaryFree - primaryReads) + alive.replica * replicaQps;
    const readsFail = primaryReadsFail + Math.max(0, otherReads - sharedCapacity);
    const readCapacity = primaryFree + alive.replica * replicaQps;
    const pool = primaryTotal + alive.replica * replicaQps;
    // Shared reads spread in proportion to the room each database has left.
    const primaryRoom = Math.max(0, primaryFree - primaryReads);
    const evenShare = sharedCapacity === 0 ? 0 : otherReads * (primaryRoom / sharedCapacity);
    const primaryLoad = (applied + primaryReads + evenShare) / primaryTotal;
    const dbLoad = Math.max((applied + dbReads) / pool, primaryLoad);

    const failed = (appFail + entryFail) * (traffic.legit / Math.max(arriving, 1)) + writesFail + readsFail;
    const errorRate = rps === 0 ? 0 : Math.min(1, failed / (rps - blocked || 1));

    // p95: the slowest kind of request that still makes up at least 5% of traffic.
    const appTime = distanceMs + 15 + wait(appLoad) + (entries > 0 ? wait(entryLoad) - 10 : 0);
    const dbTime = 5 + wait(dbLoad);
    const missShare = arriving === 0 ? 0 : (dbReads + (alive.queue > 0 ? 0 : writes)) / arriving;
    let p95 = alive.cdn > 0 ? 20 : appTime;
    if (dynamicRps / Math.max(arriving, 1) >= 0.05) p95 = Math.max(p95, appTime + (missShare >= 0.05 ? dbTime : 2));
    p95 = Math.round(p95);

    const floor = Math.max(rps - blocked, 1) * 0.01;
    let cause: Cause | undefined;
    if (strandedShare * origin > floor) {
      cause = { kind: "front-dead", share: strandedShare };
    } else if (entryFail > floor) {
      cause = { kind: "entry", load: Math.round(reached), capacity: Math.round(entryLimit), proxy: alive.lb === 0 || proxyCapacity < entryCapacity };
    } else if (connShare < 0.99 && origin > 0) {
      cause = { kind: "db-conns", servers: alive.server, connections, limit: connectionLimit };
    } else if (appFail > floor) {
      if (entries === 0 && built.server > 1) cause = { kind: "no-lb", servers: built.server };
      else if (usable === 0) cause = { kind: "servers-down" };
      else if (slowShare > 0 && alive.proxy === 0 && toApp <= appCapacity)
        cause = { kind: "slow-clients", load: Math.round(toApp), work: Math.round(work), capacity: appCapacity };
      else cause = { kind: "app", load: Math.round(work), capacity: appCapacity, abuse: Math.round(abusePassed) };
    } else if (writesFail > floor || (alive.queue > 0 && delay > MAX_QUEUE_DELAY_S && writeCap < primaryTotal)) {
      cause =
        writeCap < primaryTotal
          ? { kind: "hot-row", load: Math.round(writes), capacity: writeCap }
          : { kind: "db-writes", load: Math.round(writes), capacity: primaryTotal };
    } else if (primaryReadsFail > floor) {
      cause = { kind: "db-reads", load: Math.round(primaryReads), capacity: Math.round(primaryFree), primary: true };
    } else if (readsFail > floor) {
      cause = { kind: "db-reads", load: Math.round(dbReads), capacity: Math.round(readCapacity), cold: warm < 1 && alive.cache > 0 };
    } else if (delay > MAX_QUEUE_DELAY_S) {
      cause = { kind: "backlog", waiting: Math.round(backlog), delay: Math.round(delay) };
    } else if (mod.flaw && second >= flawAt) {
      cause = { kind: "flaw", text: mod.flaw };
    } else if (p95 > spec.p95Ms) {
      const part = wait(dbLoad) > 50 ? "db" : wait(appLoad) > 50 ? "app" : "network";
      cause = { kind: "slow", p95, goal: spec.p95Ms, part };
    }

    const present = (kind: PartKind) => alive[kind] > 0;
    const edgeLoad = alive.cdn > 0 ? 0.2 : 0;
    const cacheLoad = alive.cache > 0 ? 0.3 : 0;
    const meters: Record<Tier, string> = {
      edge: alive.cdn > 0 ? `${n(staticRps)} static/s at the edge` : staticRps > 0 ? `${n(staticRps)} static/s go to servers` : "",
      entry: entries > 0 ? `${n(reached)} / ${entryLimit === Infinity ? "∞" : n(entryLimit)} req/s` : "No front door",
      app:
        `${n(work)} / ${n(appCapacity)} req/s` +
        (alive.pooler > 0 ? "" : ` · ${n(connections)} / ${n(connectionLimit)} conns`),
      cache: alive.cache > 0 ? `${Math.round(hitRate * 100)}% hits · ${n(cached)} reads/s` : reads > 0 ? "Every read goes to the database" : "",
      data:
        `${n(dbReads + applied)} / ${n(pool)} queries/s · ${n(dbReads)} reads, ${n(applied)} writes` +
        (alive.queue > 0 && backlog > 0 ? ` · ${n(backlog)} queued` : ""),
    };
    ticks.push({
      second,
      rps: Math.round(rps),
      served: Math.round(rps - failed),
      errorRate,
      p95,
      ok: !cause,
      load: { edge: edgeLoad, entry: entryLoad, app: Math.max(appLoad, connShare < 1 ? 1.01 : 0), cache: cacheLoad, data: dbLoad },
      state: {
        edge: stateOf(edgeLoad, present("cdn") || present("dns")),
        entry: strandedShare > 0 ? "over" : stateOf(entryLoad === 0 && entries > 0 ? 0.2 : entryLoad, entries > 0 || present("limiter")),
        app: stateOf(connShare < 1 ? 1.01 : appLoad, alive.server > 0),
        cache: stateOf(alive.cache > 0 ? (warm < 1 ? 0.9 : cacheLoad) : 0, present("cache")),
        data: stateOf(dbLoad, true),
      },
      alive,
      backlog: Math.round(backlog),
      meters,
      event: now.map((event) => event.label).filter(Boolean).join(" ") || undefined,
      cause,
    });
  }

  const failedTick = ticks.find((tick) => !tick.ok);
  const okShare = ticks.filter((tick) => tick.ok).length / ticks.length;
  return { ticks, passed: okShare >= 0.95, cause: failedTick?.cause, failedAt: failedTick?.second };
}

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
    case "entry":
      return cause.proxy
        ? `The reverse proxies are full: ${n(cause.load)} requests a second for ${n(cause.capacity)}.`
        : `The front door is full: ${n(cause.load)} requests a second for ${n(cause.capacity)}.`;
    case "front-dead":
      return `A front door died and DNS still sends ${Math.round(cause.share * 100)}% of users to its address.`;
    case "db-conns":
      return `The database ran out of connections: ${cause.servers} servers hold ${n(cause.connections)} for ${n(cause.limit)} slots, so requests wait and time out.`;
    case "slow-clients":
      return `Slow uploads tie up the servers: ${n(cause.load)} requests a second take ${n(cause.work)} of server time, and you have ${n(cause.capacity)}.`;
    case "db-reads":
      if (cause.cold) return `The cache restarted empty and every miss hit the database: ${n(cause.load)} reads a second for ${n(cause.capacity)}.`;
      return cause.primary
        ? `The primary database can't keep up with reads: ${n(cause.load)} a second for ${n(cause.capacity)}, while the replicas sit idle.`
        : `The database can't keep up with reads: ${n(cause.load)} a second for ${n(cause.capacity)}.`;
    case "slow":
      return cause.part === "network"
        ? `Too slow for far-away users: ${cause.p95} ms, goal ${cause.goal} ms. The distance itself is the problem.`
        : `Too slow: ${cause.p95} ms, goal ${cause.goal} ms. ${cause.part === "db" ? "The database is" : "The servers are"} close to full.`;
  }
}
