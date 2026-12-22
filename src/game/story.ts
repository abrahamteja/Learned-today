import { homeRow, SERVICES, SLOT_HOST, type Wiring } from "./canvas";
import { kindOn, L4_ONLY, NO_TRANSACTIONS } from "./kinds";
import type { Board, Frame, Gauge, Kit, Run, Slot, TierState } from "./types";
import { RUN_SECONDS } from "./types";

// The engine behind Story mode: one company's system, from a single server to many services.
// Requests come in at the edge, pass the front door, get handled by app servers (or by services
// split out of the app), then hit the cache and the database. Slow work can go to a queue.
// Beside the request path sit three lanes a reviewer always checks: security, logs and alerts,
// and data. A board missing a part the level requires fails at once, with the reviewer's note.

export type StoryRollout = "all" | "rolling" | "canary";

/** How a design decision changes the system. Everything is optional; {} changes nothing. */
export interface StoryMod {
  /** A correctness bug that fails the run from the wave's first surprise on, in one sentence. */
  flaw?: string;
  /** Attacks and bad changes with these tags are stopped. */
  gate?: string[];
  /** What the toast says when the gate stops something. */
  stops?: string;
  /** Outages of these dependencies stop hurting requests: the work waits, or a fallback answers. */
  absorbs?: string[];
  /** How a deploy reaches servers. Default all at once. */
  rollout?: StoryRollout;
  /** Database queries for each dynamic request, when the design changes it. */
  dbPerRequest?: number;
  /** Replaces the level's cache hit rate. */
  cacheHit?: number;
  /** Share of database reads that must go to the primary. Default 0. */
  primaryReadShare?: number;
  /** What the autoscaler watches. Default CPU. */
  scale?: "cpu" | "requests" | "schedule";
  /** Share of writes that land on the busiest primary or shard. Default even. */
  hotShare?: number;
  /** Parts this design needs on the board to work, like an event bus to publish to. */
  needs?: string | string[];
}

export type StoryEvent =
  /** Traffic multiplies by factor, reached over `ramp` seconds. Bot traffic counts as abuse. */
  | { at: number; kind: "spike"; factor: number; until?: number; ramp?: number; bots?: boolean; label: string }
  | { at: number; kind: "kill"; part: string; label: string }
  /** The cache restarts empty and fills back up over a few seconds. */
  | { at: number; kind: "flush"; label: string }
  /** A deploy. errorRate 0 is a good one. With `service`, only that service's share breaks once it's split out. */
  /** `everywhere` changes, like a schema migration, hit every server at once whatever the rollout. */
  | { at: number; kind: "change"; tags: string[]; errorRate: number; service?: string; everywhere?: boolean; label: string }
  /** Unless a part or a design choice with a matching gate stops it, it's a breach and the run fails. */
  | { at: number; kind: "attack"; tags: string[]; breach: string; label: string }
  /** A dependency fails or slows down for `share` of requests. A slow one ties up every app server. */
  | { at: number; kind: "outage"; target: string; share: number; until?: number; slow?: boolean; label: string }
  /** Report queries a second against the database, unless a warehouse takes them. */
  | { at: number; kind: "scan"; qps: number; label: string }
  /** The whole region goes dark. */
  | { at: number; kind: "region"; label: string }
  /** Extra writes a second, like a big import. */
  | { at: number; kind: "burst"; writes: number; until?: number; label: string };

/** The traffic a story level's board is tested against. */
export interface StorySpec {
  /** Requests a second. */
  rps: number;
  /** Share of requests for photos and scripts, which a CDN can serve. */
  staticShare?: number;
  /** Database queries for each dynamic request. */
  dbPerRequest: number;
  /** Share of queries that only read. */
  readShare: number;
  /** Share of reads a cache can answer. */
  cacheHit?: number;
  /** Share of all traffic from scrapers and bots that a rate limiter should turn away. */
  abuseShare?: number;
  /** Share of dynamic requests that start slow work, like an email. */
  jobShare?: number;
  /** Extra app work for each job done inline: 1 doubles the request. */
  jobCost?: number;
  /** Services split out of the app, with their share of dynamic traffic. Without their part, the app handles it. */
  services?: { part: string; share: number }[];
  /** Availability goal. The error budget is what's left over 30 seconds. */
  sloPct: number;
  /** Most seconds a job may wait in the queue. */
  maxLagS?: number;
  /** Design choices made in earlier levels, still in place. */
  carried?: StoryMod;
}

export interface StoryKit extends Kit {
  /** What the reviewer says when a required part is missing, by part id. */
  review: Record<string, string>;
}

export interface StoryLevelInput {
  spec: StorySpec;
  start: Record<string, number>;
  slots: Slot<StoryMod>[];
  /** Parts a reviewer requires on the board, checked before anything runs. */
  musts: string[];
}

export const SERVER_RPS = 1000;
export const DB_QPS = 1000;
export const REPLICA_QPS = 1000;
export const WORKER_JOBS = 500;
export const LB_RPS = 50000;
export const GATEWAY_RPS = 20000;
/** Seconds after a bad deploy before customers complain, with no alerts. */
export const COMPLAINT_S = 10;
/** Seconds for a person to roll back once someone notices. */
export const ROLLBACK_S = 4;
/** Seconds a standby takes to become the primary. */
export const FAILOVER_S = 2;
/** Seconds a flushed cache takes to fill back up. */
export const CACHE_WARMUP_S = 6;
/** Share of capacity left when every server is stuck waiting on a slow dependency. */
export const STUCK_SHARE = 0.2;
export const AUTOSCALE_MAX = 8;

const n = (value: number) => Math.round(value).toLocaleString("en-US");
const pct = (value: number) => `${(Math.round(value * 1000) / 10).toLocaleString("en-US")}%`;

function stateOf(load: number, present: boolean): TierState {
  if (!present) return "missing";
  if (load === 0) return "idle";
  if (load > 1) return "over";
  if (load > 0.8) return "hot";
  return "ok";
}

interface ChangeState {
  at: number;
  errorRate: number;
  service?: string;
  blocked: boolean;
  detectAt: number;
  rollbackAt: number;
  rollout: StoryRollout;
}

function exposure(change: ChangeState, second: number): number {
  if (change.blocked || second < change.at || second >= change.rollbackAt) return 0;
  const age = second - change.at;
  if (change.rollout === "all") return 1;
  if (change.rollout === "rolling") return Math.min(1, (age + 1) * 0.25);
  // Canary: 5% for five seconds. If alerts fired by then, it never goes wider.
  if (age < 5 || change.detectAt < change.at + 5) return 0.05;
  return Math.min(1, 0.05 + (age - 4) * 0.25);
}

/** Part names a reviewer would flag as missing, in board order. On a canvas, a part that isn't wired counts as missing. */
export function missingMusts(kit: StoryKit, level: StoryLevelInput, board: Board, wiring?: Wiring): string[] {
  const count = (id: string) => (wiring ? wiring.alive[id] : (level.start[id] ?? 0) + (board.bought[id] ?? 0)) ?? 0;
  return level.musts.filter((id) => count(id) <= 0).filter((id) => kit.parts[id]);
}

/** What the reviewer says about a required part that's missing or not wired. */
export function reviewNote(kit: StoryKit, id: string, wiring?: Wiring): string {
  const loose = wiring?.loose[id];
  if (loose) return `Reviewer: ${kit.parts[id].name} is on the board, but ${loose}`;
  return `Reviewer: ${kit.review[id]}`;
}

/**
 * What a reviewer rejects about the technology a part runs as, before anything runs. Rootcart charges
 * a card and saves the order together, so its main database needs transactions. And once requests
 * are routed to services by URL, something has to read the URL.
 */
export function kindVetoes(level: StoryLevelInput, board: Board, alive: Record<string, number>): { part: string; text: string }[] {
  const kinds = board.canvas?.kinds;
  const out: { part: string; text: string }[] = [];
  const db = kindOn(kinds, "db");
  if (alive.db > 0 && db && NO_TRANSACTIONS.includes(db.id))
    out.push({
      part: "db",
      text: `Reviewer: checkout charges a card and saves the order in one transaction. ${db.name} has no multi-row transactions, so a failed write leaves a charge with no order. Keep orders in a SQL database like Postgres.`,
    });
  const lb = kindOn(kinds, "lb");
  const routed = (level.spec.services ?? []).some((service) => alive[service.part] > 0);
  if (alive.lb > 0 && !(alive.gateway > 0) && routed && lb && L4_ONLY.includes(lb.id))
    out.push({
      part: "lb",
      text: `Reviewer: an ${lb.name} works at L4 and only sees addresses and ports, so it can't send checkout requests to the payments service. Use an L7 balancer like Nginx or an ALB, or add an API gateway.`,
    });
  return out;
}

/** Play a board through one wave, second by second. With a wiring, only wired parts work. Pure. */
export function runStory(kit: StoryKit, level: StoryLevelInput, board: Board, open: string[], events: StoryEvent[], wiring?: Wiring): Run {
  const { spec } = level;
  const alive: Record<string, number> = {};
  for (const id of Object.keys(kit.parts)) alive[id] = wiring ? (wiring.alive[id] ?? 0) : (level.start[id] ?? 0) + (board.bought[id] ?? 0);

  const mod: StoryMod = {};
  const gates: { tags: string[]; stops?: string }[] = [];
  const absorbed = new Set<string>();
  const chosen = level.slots
    .filter((slot) => open.includes(slot.id))
    .map((slot) => ({ slot: slot.id, mod: slot.options.find((o) => o.id === board.choices[slot.id])?.mod }));
  const rowOf = (part: string) => board.canvas?.rows?.[part] ?? homeRow(part);
  // Where the run's first design flaw shows on the board: the part its decision belongs to.
  let flawRow: string | undefined;
  for (const { slot, mod: choice } of [{ slot: "", mod: spec.carried }, ...chosen]) {
    if (!choice) continue;
    const { gate, stops, absorbs, needs, ...rest } = choice;
    const absent = [needs ?? []].flat().find((id) => alive[id] <= 0);
    if (absent) {
      const name = kit.parts[absent].name.toLowerCase();
      if (!mod.flaw) {
        mod.flaw = `Your design needs ${/^[aeiou]/.test(name) ? "an" : "a"} ${name}, but there isn't one on the board.`;
        flawRow = rowOf(absent);
      }
      continue;
    }
    if (rest.flaw && !mod.flaw && SLOT_HOST[slot]) flawRow = rowOf(SLOT_HOST[slot]);
    Object.assign(mod, rest);
    if (gate) gates.push({ tags: gate, stops });
    for (const target of absorbs ?? []) absorbed.add(target);
  }
  // Parts that stop attacks or absorb outages on their own.
  const partGates: Record<string, { tags: string[]; stops: string }> = {
    secrets: { tags: ["leaked-key"], stops: "The leaked file holds no keys: they live in the secrets manager." },
    waf: { tags: ["xss", "bots"], stops: "The web firewall blocked the attack at the edge." },
    backups: { tags: ["data-loss"], stops: "You restored the lost table from the last backup." },
    ci: { tags: ["tested"], stops: "The test suite caught the bug, so the deploy never shipped." },
    mesh: { tags: ["plain-traffic"], stops: "Traffic between services is encrypted, so the sniffer reads nothing." },
    svcdb: { tags: ["schema"], stops: "The migration only touched its own service's database." },
    pay: { tags: ["card-scope"], stops: "Card numbers only live in the payments service, so the leak held none." },
  };
  const hasWorkers = () => alive.queue > 0 && alive.worker > 0;

  const budget = ((100 - spec.sloPct) / 100) * RUN_SECONDS;
  const flawAt = mod.flaw ? Math.min(...events.map((event) => event.at), RUN_SECONDS) : RUN_SECONDS;
  const missing = missingMusts(kit, level, board, wiring);
  const vetoes = kindVetoes(level, board, alive);
  const staticShare = spec.staticShare ?? 0;
  const dbPerRequest = mod.dbPerRequest ?? spec.dbPerRequest;
  const baseHit = mod.cacheHit ?? spec.cacheHit ?? 0;
  const primaryReadShare = mod.primaryReadShare ?? 0;
  const rollout = mod.rollout ?? "all";
  const services = spec.services ?? [];
  const jobShare = spec.jobShare ?? 0;
  const jobCost = spec.jobCost ?? 1;

  const changes: ChangeState[] = [];
  const outages: Extract<StoryEvent, { kind: "outage" }>[] = [];
  let breach: { at: number; text: string } | undefined;
  let flushedAt = -Infinity;
  let dbDownAt = Infinity;
  let dbBackAt = Infinity;
  let regionDownAt = Infinity;
  let regionBackAt = Infinity;
  let scans = 0;
  let scaled = 0;
  const booting: number[] = [];
  let hotStreak = 0;
  let backlog = 0;
  let used = 0;
  let failedAt: number | undefined;
  let firstCause: string | undefined;
  let failedRow: string | undefined;
  const frames: Frame[] = [];

  for (let second = 0; second < RUN_SECONDS; second++) {
    const labels: string[] = [];
    for (const event of events.filter((e) => e.at === second)) {
      if (event.label) labels.push(event.label);
      if (event.kind === "kill") {
        if (event.part === "db") {
          // A standby takes over, and is used up: the next failure needs another one.
          const up = alive.db > 0 && !(second >= dbDownAt && second < dbBackAt);
          if (up) {
            dbDownAt = second;
            dbBackAt = alive.standby > 0 ? second + FAILOVER_S : Infinity;
            if (alive.standby > 0) alive.standby--;
          }
        } else if (alive[event.part] > 0) alive[event.part]--;
      } else if (event.kind === "flush") {
        flushedAt = second;
      } else if (event.kind === "region") {
        regionDownAt = second;
        if (alive.region > 0 && alive.failover > 0) regionBackAt = second + 1;
      } else if (event.kind === "scan") {
        scans += event.qps;
      } else if (event.kind === "outage") {
        outages.push(event);
      } else if (event.kind === "attack" || event.kind === "change") {
        const partGate = Object.entries(partGates).find(([id, g]) => alive[id] > 0 && g.tags.some((t) => event.tags.includes(t)));
        const optionGate = gates.find((g) => g.tags.some((t) => event.tags.includes(t)));
        if (optionGate) labels.push(optionGate.stops ?? "Your design stopped it.");
        else if (partGate) labels.push(partGate[1].stops);
        if (event.kind === "attack") {
          if (!optionGate && !partGate) breach ??= { at: second, text: event.breach };
        } else {
          const blocked = Boolean(optionGate || partGate);
          const detectAt = event.errorRate > 0 ? second + (alive.alerts > 0 ? 1 : COMPLAINT_S) : Infinity;
          changes.push({
            at: second,
            errorRate: event.errorRate,
            service: event.service,
            blocked,
            detectAt,
            rollbackAt: detectAt + ROLLBACK_S,
            rollout: event.everywhere ? "all" : rollout,
          });
        }
      }
    }

    // Autoscaled servers that finished booting join the fleet.
    while (booting.length && booting[0] <= second) {
      booting.shift();
      scaled++;
    }
    const scaling = alive.autoscale > 0 ? (mod.scale ?? "cpu") : undefined;

    // Traffic this second. Bots count as abuse; a web firewall drops them before anything else.
    let factor = 1;
    let botFactor = 1;
    for (const event of events) {
      if (event.kind !== "spike" || second < event.at || (event.until !== undefined && second >= event.until)) continue;
      const ramped = 1 + (event.factor - 1) * Math.min(1, (second - event.at + 1) / (event.ramp ?? 1));
      if (event.bots) {
        if (alive.waf > 0) {
          if (second === event.at) labels.push("The web firewall is dropping the bot traffic.");
          continue;
        }
        botFactor *= ramped;
      } else factor *= ramped;
    }
    const abuseShare = spec.abuseShare ?? 0;
    const legit = spec.rps * (1 - abuseShare) * factor;
    const bots = spec.rps * (1 - abuseShare) * (botFactor - 1);
    const abuse = spec.rps * abuseShare * factor + bots;
    const demand = legit + abuse;
    const limited = alive.limiter > 0 || alive.gateway > 0;
    const toApp = limited ? legit : demand;
    const abuseIn = limited ? 0 : abuse;

    const notes: string[] = [];
    const noteRows: string[] = [];
    const say = (row: string, text: string) => {
      notes.push(text);
      noteRows.push(row);
    };
    let appDemand = 0;
    const meters: Record<string, string> = {};
    const load: Record<string, number> = {};
    let failed = 0;

    const regionDown = second >= regionDownAt && second < regionBackAt;
    if (regionDown) {
      failed = demand;
      say("edge", 
        alive.region > 0
          ? "Your second region is up, but without DNS failover nobody is sent there."
          : "Your only region is down, and every request goes nowhere.",
      );
    } else {
      // Edge: a CDN serves photos and scripts. Without one, the app serves them too.
      const staticReqs = toApp * staticShare;
      const cdn = alive.cdn > 0;
      const dynamic = toApp * (1 - staticShare);
      meters.edge = cdn ? `${n(staticReqs)} photos/s from the CDN` : staticReqs > 0 ? `${n(staticReqs)} photos/s go to your servers` : `${n(demand)} req/s`;
      if (abuse > 0) meters.edge += limited ? "" : ` · ${n(abuse)} bot req/s`;

      // Front door.
      const entryCap = alive.lb * LB_RPS + alive.gateway * GATEWAY_RPS;
      const entryLoad = toApp + abuseIn;
      load.entry = entryCap === 0 ? 0 : entryLoad / entryCap;
      meters.entry =
        entryCap === 0
          ? "None: traffic goes straight to one server"
          : `${n(entryLoad)} / ${n(entryCap)} req/s` + (abuse > 0 && limited ? ` · ${n(abuse)} turned away` : "");
      if (entryCap > 0 && entryLoad > entryCap) {
        failed += entryLoad - entryCap;
        say("entry", `The front door is overloaded: ${n(entryLoad)} requests a second for ${n(entryCap)}.`);
      }

      // Jobs: to workers through the queue, or done inline by the app.
      const jobs = dynamic * jobShare;
      const queued = hasWorkers();
      const workerCap = alive.worker * WORKER_JOBS;
      if (queued) {
        const emailDown = outages.some((o) => o.target === "email" && second >= o.at && (o.until === undefined || second < o.until));
        backlog += jobs;
        const done = emailDown ? 0 : Math.min(backlog, workerCap);
        backlog -= done;
        load.jobs = workerCap === 0 ? 0 : (done + backlog) / workerCap;
        const lag = workerCap > 0 ? backlog / workerCap : 0;
        meters.jobs = `${n(jobs)} / ${n(workerCap)} jobs/s` + (backlog > 1 ? ` · ${n(backlog)} waiting` : "");
        if (emailDown) meters.jobs += " · email is down, jobs wait";
        if (spec.maxLagS !== undefined && lag > spec.maxLagS && !emailDown)
          say("jobs", `Workers can't keep up: jobs are ${Math.round(lag)} seconds late. The goal is ${spec.maxLagS}.`);
      } else if (jobs > 0) {
        meters.jobs = alive.queue > 0 ? "A queue with no workers" : `${n(jobs)} jobs/s done inline by the app`;
      }

      // App servers and split-out services. A slow dependency with no fallback ties up every server.
      const stuck = outages.some(
        (o) => o.slow && !absorbed.has(o.target) && second >= o.at && (o.until === undefined || second < o.until),
      );
      const direct = entryCap === 0;
      const units = (part: string) => (direct ? Math.min(1, alive[part]) : alive[part]);
      let appShare = 1;
      const split: { part: string; share: number }[] = [];
      // A service without its own servers yet is still handled by the app.
      for (const service of services) if (alive[service.part] > 0) split.push(service);
      for (const service of split) appShare -= service.share;
      const inlineWork = queued ? 0 : jobs * jobCost;
      const appWork = dynamic * appShare + (cdn ? 0 : staticReqs) + abuseIn + inlineWork * appShare;
      appDemand = appWork;
      const appUnits = units("server") + (direct ? 0 : scaled);
      const appCap = appUnits * SERVER_RPS * (stuck ? STUCK_SHARE : 1);
      let appFailed = Math.max(0, appWork - appCap);
      const partLoads: Record<string, number> = { server: appCap === 0 ? (appWork > 0 ? Infinity : 0) : appWork / appCap };
      let serviceText = `${n(appWork)} / ${n(appCap)} req/s on ${appUnits} server${appUnits === 1 ? "" : "s"}`;
      for (const service of split) {
        const work = dynamic * service.share + inlineWork * service.share;
        const cap = units(service.part) * SERVER_RPS * (stuck ? STUCK_SHARE : 1);
        appFailed += Math.max(0, work - cap);
        partLoads[service.part] = cap === 0 ? Infinity : work / cap;
        serviceText += ` · ${kit.parts[service.part].name} ${n(work)} / ${n(cap)}`;
      }
      load.app = Math.max(...Object.values(partLoads));
      meters.app = serviceText;
      if (appFailed > 0) {
        failed += appFailed;
        if (stuck) {
          const slow = outages.find((o) => o.slow && !absorbed.has(o.target));
          say("app", `Every server is stuck waiting on ${slow?.target ?? "a slow service"}, so they can only take ${n(appCap)} requests a second.`);
        } else if (direct && alive.server > 1)
          say("app", `With no load balancer, all ${n(dynamic)} requests a second go to one server. The others sit idle.`);
        else if (!cdn && staticReqs > 0 && appWork - staticReqs <= appCap)
          say("app", `Your servers spend ${n(staticReqs)} requests a second sending plant photos, and run out of room.`);
        else if (abuseIn > 0 && appWork - abuseIn <= appCap)
          say("app", `Scrapers send ${n(abuseIn)} requests a second and nothing turns them away, so customers can't get in.`);
        else if (inlineWork > 0 && appWork - inlineWork <= appCap)
          say("app", `Servers send emails while customers wait. That doubles the work on ${n(jobs)} requests a second.`);
        else say("app", `Servers are overloaded: ${n(appWork)} requests a second for ${n(appCap)} of room on the app.`);
      }

      // Dependencies that fail outright: requests that need them fail, unless the work can wait.
      for (const o of outages) {
        if (o.slow || absorbed.has(o.target) || second < o.at || (o.until !== undefined && second >= o.until)) continue;
        if (o.target === "email" && queued) continue;
        failed += dynamic * o.share;
        say("app", `${o.target[0].toUpperCase()}${o.target.slice(1)} is down, and ${pct(o.share)} of requests wait on it and fail.`);
      }

      // Cache, then the database.
      const queries = dynamic * dbPerRequest;
      const reads = queries * spec.readShare;
      const sinceFlush = second - flushedAt;
      const warm = sinceFlush >= CACHE_WARMUP_S ? 1 : Math.max(0, sinceFlush / CACHE_WARMUP_S);
      const hit = alive.cache > 0 ? baseHit * warm : 0;
      const misses = reads * (1 - hit);
      if (alive.cache > 0) {
        load.cache = hit;
        meters.cache = `${n(reads * hit)} of ${n(reads)} reads/s from memory` + (warm < 1 ? " · warming up" : "");
      }
      const writes = queries * (1 - spec.readShare) + events.reduce(
        (sum, e) => sum + (e.kind === "burst" && second >= e.at && (e.until === undefined || second < e.until) ? e.writes : 0),
        0,
      );
      const reportLoad = alive.warehouse > 0 ? 0 : scans;
      const replicaCap = alive.replica * REPLICA_QPS;
      const toReplicas = alive.replica > 0 ? misses * (1 - primaryReadShare) : 0;
      const spill = Math.max(0, toReplicas - replicaCap);
      const dbDown = second >= dbDownAt && second < dbBackAt;
      const primaries = 1 + alive.shard;
      const dbCap = dbDown || alive.db <= 0 ? 0 : primaries * DB_QPS;
      const primaryLoad = writes + (misses - toReplicas) + spill + reportLoad;
      // Writes pile onto the busiest primary when the shard key isn't spread evenly.
      const hot = mod.hotShare && primaries > 1 ? mod.hotShare : 1 / primaries;
      const writeRoom = dbCap === 0 ? 0 : Math.min(dbCap, DB_QPS / hot);
      load.db = dbCap === 0 ? (primaryLoad > 0 ? Infinity : 0) : Math.max(primaryLoad / dbCap, writes / writeRoom, replicaCap ? toReplicas / replicaCap : 0);
      meters.db = dbCap === 0
        ? dbDown && dbBackAt < Infinity ? "Primary died: standby taking over" : "Primary is down"
        : `${n(primaryLoad)} / ${n(dbCap)} queries/s` + (alive.replica > 0 ? ` · replicas ${n(toReplicas)} / ${n(replicaCap)}` : "") + (reportLoad > 0 ? ` · ${n(reportLoad)} from reports` : "");
      if (dynamic > 0) {
        if (dbCap === 0) {
          failed += dynamic;
          say("db", 
            dbBackAt < Infinity
              ? "The primary database died. The standby is taking over."
              : "The database died, and nothing can take its place.",
          );
        } else {
          const over = Math.max(0, primaryLoad - dbCap) / Math.max(primaryLoad, 1);
          const writeOver = writes > writeRoom ? (writes - writeRoom) / Math.max(queries, 1) : 0;
          const share = Math.min(1, Math.max(over, writeOver));
          if (share > 0.0005) {
            failed += dynamic * share;
            if (writeOver > 0 && writeOver >= over)
              say("db", `${pct(hot)} of writes land on one shard, which takes ${n(DB_QPS)} a second.`);
            else if (reportLoad > 0)
              say("db", `Reports run on the live database: ${n(reportLoad)} heavy queries a second on top of customers.`);
            else if (warm < 1 && alive.cache > 0)
              say("db", `The cache restarted empty, so ${n(misses)} reads a second hit the database.`);
            else
              say("db", `The database is overloaded: ${n(primaryLoad)} queries a second for ${n(dbCap)}.`);
          }
        }
      }

      // Bad deploys.
      for (const change of changes) {
        const exposed = exposure(change, second) * change.errorRate;
        if (exposed <= 0) continue;
        const service = services.find((s) => s.part === change.service);
        const scope = service && alive[service.part] > 0 ? service.share : 1;
        failed += dynamic * exposed * scope;
        say("app", 
          scope < 1
            ? `A bad ${kit.parts[change.service!].name.toLowerCase()} deploy fails ${pct(exposed * scope)} of requests. The rest of the site is fine.`
            : `A bad deploy fails ${pct(exposed)} of requests, and nobody has rolled it back yet.`,
        );
      }
    }

    if (wiring?.broken) failed = demand;
    const failShare = demand === 0 ? 0 : Math.min(1, failed / demand);
    used += failShare;

    if (scaling === "requests") {
      const target = Math.min(AUTOSCALE_MAX, Math.max(0, Math.ceil(appDemand / (SERVER_RPS * 0.9)) - alive.server));
      const coming = scaled + booting.length;
      if (target > coming) for (let i = coming; i < target; i++) booting.push(second + (alive.warm > 0 ? 1 : 3));
      else if (target < scaled) scaled = target;
    } else if (scaling === "cpu") {
      hotStreak = (load.app ?? 0) > 0.9 ? hotStreak + 1 : 0;
      if (hotStreak >= 3 && scaled + booting.length < AUTOSCALE_MAX) booting.push(second + (alive.warm > 0 ? 1 : 3));
    }

    let cause: string | undefined;
    if (failedAt === undefined) {
      let row: string | undefined;
      if (wiring?.broken) {
        cause = wiring.broken;
        row = !(alive.dns > 0) ? "edge" : SERVICES.some((id) => alive[id] > 0) ? "db" : "app";
      } else if (missing.length > 0) {
        cause = reviewNote(kit, missing[0], wiring);
        row = rowOf(missing[0]);
      } else if (vetoes.length > 0) {
        cause = vetoes[0].text;
        row = rowOf(vetoes[0].part);
      } else if (mod.flaw && second >= flawAt) {
        cause = mod.flaw;
        row = flawRow;
      } else if (breach && second >= breach.at) cause = breach.text;
      else if (used > budget + 1e-9) {
        cause = notes[0] ?? "The error budget ran out.";
        row = noteRows[0];
      } else if (spec.maxLagS !== undefined && notes.some((note) => note.startsWith("Workers"))) {
        cause = notes.find((note) => note.startsWith("Workers"));
        row = "jobs";
      }
      if (cause) {
        failedAt = second;
        firstCause = cause;
        failedRow = row;
      }
    } else cause = firstCause;

    const state: Record<string, TierState> = {};
    for (const tier of kit.tiers) {
      const present =
        Object.keys(kit.parts).some((id) => kit.parts[id].tier === tier.id && alive[id] > 0) ||
        level.slots.some((slot) => slot.tier === tier.id && open.includes(slot.id) && board.choices[slot.id]);
      if (tier.lane === "control") {
        const lacking = missing.some((id) => kit.parts[id].tier === tier.id);
        state[tier.id] = lacking ? "over" : present ? "ok" : "missing";
      } else state[tier.id] = stateOf(load[tier.id] ?? 0, present || (tier.id === "app" && scaled > 0));
    }
    if (breach && second >= breach.at) state.secure = "over";
    if (regionDown) for (const tier of kit.tiers) if (tier.lane === "traffic") state[tier.id] = "over";

    const gauges: Gauge[] = [
      { label: "Errors", value: pct(failShare), bad: failShare > 0.001 },
      { label: "Servers", value: `${alive.server + scaled}${booting.length ? ` +${booting.length}` : ""}` },
    ];

    frames.push({
      second,
      ok: failedAt === undefined,
      state,
      alive: { ...alive, server: alive.server + scaled },
      gauges,
      meters,
      health: Math.max(0, 1 - used / budget),
      failing: failShare,
      served: Math.max(0, legit - Math.min(failed, legit)),
      event: labels.join(" ") || undefined,
      cause: failedAt === undefined ? (failShare > 0.001 ? notes[0] : undefined) : cause,
    });
  }

  return { frames, passed: failedAt === undefined, failedAt, cause: firstCause, ...(failedRow ? { where: failedRow } : {}) };
}
