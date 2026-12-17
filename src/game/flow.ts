import type { Board, Frame, Gauge, Kit, Run, Slot, TierState } from "./types";
import { RUN_SECONDS } from "./types";

// The engine behind the DevOps and data worlds. Load flows down a path of tiers; parts add
// capacity or behavior; surprises (spikes, crashes, bad changes, backfills) arrive on a clock.
// A run fails when it spends its error budget, falls too far behind, or hits a correctness bug.

/** What a part does on the board. */
export interface FlowEffect {
  /** Units a second it handles on its tier. */
  capacity?: number;
  /** Holds load the next tier can't take yet, instead of dropping it. */
  buffer?: boolean;
  /** Workers that can read from the buffer at once, per copy. */
  lanes?: number;
  /** Changes carrying these tags are stopped before they ship. */
  gate?: string[];
  /** Dead servers stop getting traffic. */
  healthChecks?: boolean;
  /** Notices a rise in errors within a second. */
  alerts?: boolean;
  /** Rolls a bad change back as soon as alerts fire. */
  autoRollback?: boolean;
  /** Adds servers or workers on its own, by this signal. */
  autoscale?: "cpu" | "requests" | "schedule";
  /** New servers boot in 1 second instead of 3. */
  warm?: boolean;
  /** Multiplies the work each analyst query does in the warehouse. */
  scanFactor?: number;
  /** Units a second a separate batch cluster can recompute. */
  batchCapacity?: number;
  /** Retries and reschedules failed batch jobs. */
  orchestrator?: boolean;
  /** What the event toast says when this gate stops a change or an attack, by tag if it differs. */
  stops?: string | Record<string, string>;
  /** Watches prediction quality, so it notices wrong answers and drift within a second. */
  monitor?: boolean;
  /** Keeps every model version, so a rollback is a quick switch instead of a retrain. */
  versioned?: boolean;
  /** Retrains and checks a model in a few seconds instead of by hand. */
  pipeline?: boolean;
  /** Drops bot traffic at the edge. */
  filtersBots?: boolean;
}

/** How a design decision changes the system. */
export interface FlowMod {
  rollout?: Rollout;
  /** Seconds of delay built into the processing style, like a batch interval. */
  lagFloorS?: number;
  /** Warehouse work for each processed event. */
  storeWriteFactor?: number;
  /** Warehouse work for each analyst query. */
  scanCost?: number;
  badRows?: "halt" | "drop" | "dlq";
  backfill?: "live" | "pause" | "separate";
  /** A correctness bug that fails the run from the wave's first surprise on, in one sentence. */
  flaw?: string;
  /** Requests a second each server or model replica handles. */
  unitCapacity?: number;
  /** What starts a retrain once a model drifts. */
  retrain?: "nightly" | "hand" | "alert";
  /** Share of requests a cache answers without calling the model. */
  cacheHit?: number;
  /** The partition key spreads events evenly, so one hot key can't pile onto one partition. */
  evenKeys?: boolean;
}

/** shadow: the new model scores a sample of traffic without answering, and only a good one goes live. */
export type Rollout = "all" | "rolling" | "canary" | "bluegreen" | "shadow";

export type FlowEvent =
  /** Load multiplies by factor, reached over `ramp` seconds. */
  | { at: number; kind: "spike"; factor: number; until?: number; ramp?: number; bots?: boolean; label: string }
  | { at: number; kind: "kill"; part: string; label: string }
  /** A deploy or an upstream change. errorRate 0 is a good change. A silent one gives wrong answers, not errors. */
  /** `note` explains the wrong answers while they last; {pct} becomes their share. */
  | { at: number; kind: "change"; tags: string[]; errorRate: number; silent?: boolean; note?: string; label: string }
  /** An attack. Unless a part or a design choice with a matching gate stops it, it's a breach and the run fails. */
  | { at: number; kind: "attack"; tags: string[]; breach: string; label: string }
  /** A model's answers get worse by `slope` of requests every second until it's retrained. */
  | { at: number; kind: "drift"; slope: number; label: string }
  /** Extra events a second to recompute, on top of live traffic. */
  | { at: number; kind: "backfill"; amount: number; until: number; label: string }
  /** Analyst queries start scanning more data. */
  | { at: number; kind: "scan"; factor: number; label: string }
  /** One key starts sending `share` of all events. Unless the partition key spreads them, they all land on one partition. */
  | { at: number; kind: "skew"; share: number; label: string };

export interface FlowSpec {
  kit: "devops" | "data" | "ml" | "ai" | "sec";
  /** Requests or events a second. */
  rate: number;
  /** Availability goal. The error budget is what's left over 30 seconds. */
  sloPct: number;
  /** Freshness goal, for pipelines. */
  maxLagS?: number;
  /** Analyst queries a second hitting the warehouse. */
  queries?: number;
  scanCost?: number;
  rollout?: Rollout;
  lagFloorS?: number;
  storeWriteFactor?: number;
  /** When scheduled scaling expects the peak. */
  schedule?: { from: number; to: number };
  /** Seconds to roll back with no saved versions, when that's slower than usual. */
  rollbackS?: number;
  /** Requests a second each server or replica handles, when it isn't 1,000. */
  unitCapacity?: number;
}

export interface FlowKit extends Kit {
  path: string[];
  effects: Record<string, FlowEffect>;
  /** The part that does the work: server, worker or model replica. */
  unitPart: string;
  unit: string;
  /** Changes roll out by the chosen rollout, instead of all at once. */
  rollouts?: boolean;
  /** Failures include wrong answers, not just errors. */
  quality?: boolean;
  /** What the gauge calls the units, when it isn't Servers. */
  unitsGauge?: string;
  /** What the note says when traffic still goes to a dead unit. */
  deadNote?: string;
}

export const UNIT_CAPACITY = 1000;
export const STORE_CAPACITY = 2000;
/** Seconds after a bad change starts before users complain, with no alerts. */
export const COMPLAINT_S = 10;
/** Seconds for a person to roll back once someone notices. */
export const HUMAN_ROLLBACK_S = 4;
/** Share of wrong answers at which a quality monitor notices drift. */
export const DRIFT_ALERT = 0.02;
/** Seconds to retrain with a pipeline, and by hand without one. */
export const PIPELINE_TRAIN_S = 3;
export const MANUAL_TRAIN_S = 10;
/** Seconds a shadow run lasts, and the share of capacity it borrows to score its sample. */
export const SHADOW_S = 5;
export const SHADOW_COST = 0.2;
export const AUTOSCALE_MAX = 8;

export interface FlowLevelInput {
  spec: FlowSpec;
  start: Record<string, number>;
  slots: Slot<FlowMod, FlowEffect>[];
}

interface ChangeState {
  at: number;
  errorRate: number;
  silent: boolean;
  note?: string;
  tags: string[];
  blocked: boolean;
  detectAt: number;
  rollbackAt: number;
  rollout: Rollout;
}

function exposure(change: ChangeState, second: number): number {
  if (change.blocked || second < change.at || second >= change.rollbackAt) return 0;
  const age = second - change.at;
  switch (change.rollout) {
    case "all":
    case "bluegreen":
      return 1;
    case "shadow":
      return age < SHADOW_S ? 0 : 1;
    case "rolling":
      return Math.min(1, (age + 1) * 0.25);
    case "canary":
      // 5% for five seconds. If alerts fired by then, the canary never goes wider.
      if (age < 5 || change.detectAt < change.at + 5) return 0.05;
      return Math.min(1, 0.05 + (age - 4) * 0.25);
  }
}

function stateOf(load: number, present: boolean): TierState {
  if (!present) return "missing";
  if (load === 0) return "idle";
  if (load > 1) return "over";
  if (load > 0.8) return "hot";
  return "ok";
}

/** The toast for a gate that stopped something tagged with `tags`. */
function stopText(stops: FlowEffect["stops"], tags: string[], fallback: string): string {
  if (typeof stops === "string") return stops;
  const tag = tags.find((t) => stops?.[t]);
  return tag ? stops![tag] : fallback;
}

const n = (value: number) => Math.round(value).toLocaleString("en-US");
const pct = (value: number) => `${(Math.round(value * 1000) / 10).toLocaleString("en-US")}%`;

/** Play a board through one wave, second by second. Pure. */
export function runFlow(kit: FlowKit, level: FlowLevelInput, board: Board, open: string[], events: FlowEvent[]): Run {
  const { spec } = level;
  const units: Record<string, number> = {};
  for (const id of Object.keys(kit.parts)) units[id] = (level.start[id] ?? 0) + (board.bought[id] ?? 0);

  // Effects from every part on the board, plus the options plugged into open sockets.
  const mod: FlowMod = {};
  const optionEffects: FlowEffect[] = [];
  for (const slot of level.slots) {
    if (!open.includes(slot.id)) continue;
    const option = slot.options.find((o) => o.id === board.choices[slot.id]);
    if (!option) continue;
    Object.assign(mod, option.mod ?? {});
    if (option.effect) optionEffects.push(option.effect);
  }
  const has = (alive: Record<string, number>, key: keyof FlowEffect) =>
    Object.entries(kit.effects).some(([id, effect]) => effect[key] && alive[id] > 0) ||
    optionEffects.some((effect) => effect[key]);
  const valueOf = <K extends keyof FlowEffect>(alive: Record<string, number>, key: K): FlowEffect[K] | undefined => {
    for (const effect of optionEffects) if (effect[key] !== undefined) return effect[key];
    for (const [id, effect] of Object.entries(kit.effects)) if (effect[key] !== undefined && alive[id] > 0) return effect[key];
    return undefined;
  };
  const tierCapacity = (alive: Record<string, number>, tier: string) =>
    Object.entries(kit.effects).reduce(
      (sum, [id, effect]) => sum + (kit.parts[id].tier === tier && effect.capacity ? effect.capacity * alive[id] : 0),
      0,
    );

  const rollout = mod.rollout ?? spec.rollout ?? "rolling";
  const lagFloor = mod.lagFloorS ?? spec.lagFloorS ?? 5;
  const storeWriteFactor = mod.storeWriteFactor ?? spec.storeWriteFactor ?? 0.05;
  const budget = ((100 - spec.sloPct) / 100) * RUN_SECONDS;
  const flawAt = mod.flaw ? Math.min(...events.map((event) => event.at), RUN_SECONDS) : RUN_SECONDS;
  const unitTier = kit.parts[kit.unitPart].tier;
  const perUnit = mod.unitCapacity ?? spec.unitCapacity ?? UNIT_CAPACITY;
  const quality = Boolean(kit.quality);
  let breach: { at: number; text: string } | undefined;

  const alive = { ...units };
  const dead: Record<string, number> = {};
  const changes: ChangeState[] = [];
  const drifts: { at: number; slope: number; fixedAt: number }[] = [];
  const later: Record<number, string[]> = {};
  let scaled = 0;
  const booting: number[] = [];
  let hotStreak = 0;
  let used = 0;
  let backlog = 0;
  let scanFactor = 1;
  let failedAt: number | undefined;
  let firstCause: string | undefined;
  const frames: Frame[] = [];

  for (let second = 0; second < RUN_SECONDS; second++) {
    const labels: string[] = [...(later[second] ?? [])];
    for (const event of events.filter((e) => e.at === second)) {
      if (event.label) labels.push(event.label);
      if (event.kind === "kill" && alive[event.part] > 0) {
        alive[event.part]--;
        dead[event.part] = (dead[event.part] ?? 0) + 1;
      } else if (event.kind === "scan") {
        scanFactor *= event.factor;
      } else if (event.kind === "attack") {
        const gate = Object.entries(kit.effects).find(
          ([id, effect]) => alive[id] > 0 && effect.gate?.some((tag) => event.tags.includes(tag)),
        );
        const optionGate = optionEffects.find((effect) => effect.gate?.some((tag) => event.tags.includes(tag)));
        if (optionGate) labels.push(stopText(optionGate.stops, event.tags, "Your design stopped the attack."));
        else if (gate) labels.push(stopText(gate[1].stops, event.tags, `${kit.parts[gate[0]].name} stopped the attack.`));
        else breach ??= { at: second, text: event.breach };
      } else if (event.kind === "change") {
        const gate = Object.entries(kit.effects).find(
          ([id, effect]) => alive[id] > 0 && effect.gate?.some((tag) => event.tags.includes(tag)),
        );
        const optionGate = optionEffects.find((effect) => effect.gate?.some((tag) => event.tags.includes(tag)));
        const changeRollout = kit.rollouts ? rollout : "all";
        // A shadow run compares the new model with the old one, so a bad model never goes live.
        const caughtInShadow = changeRollout === "shadow" && event.errorRate > 0;
        const blocked = Boolean(gate) || Boolean(optionGate) || caughtInShadow;
        if (gate || optionGate)
          labels.push(
            gate
              ? stopText(gate[1].stops, event.tags, `${kit.parts[gate[0]].name} stopped it before it shipped.`)
              : stopText(optionGate?.stops, event.tags, "Tests stopped it before it shipped."),
          );
        else if (caughtInShadow)
          (later[second + SHADOW_S] ??= []).push("The shadow run showed the new model disagreeing, so it never went live.");
        // Wrong answers raise no errors: only a quality monitor sees them.
        const watched = event.silent ? has(alive, "monitor") : has(alive, "alerts");
        const detectAt = event.errorRate > 0 ? second + (watched ? 1 : COMPLAINT_S) : Infinity;
        // Rolling back a model needs a saved version to go back to.
        const versioned = spec.rollbackS === undefined || has(alive, "versioned");
        const fast = (watched && versioned && has(alive, "autoRollback")) || changeRollout === "bluegreen";
        changes.push({
          at: second,
          errorRate: event.errorRate,
          silent: Boolean(event.silent),
          note: event.note,
          tags: event.tags,
          blocked,
          detectAt,
          rollbackAt: detectAt + (fast ? 1 : versioned ? HUMAN_ROLLBACK_S : (spec.rollbackS ?? HUMAN_ROLLBACK_S)),
          rollout: changeRollout,
        });
      } else if (event.kind === "drift") {
        // A quality monitor notices once wrong answers pass the alert line; otherwise users complain.
        const monitored = has(alive, "monitor");
        const firstAge = Math.max(0, Math.ceil(DRIFT_ALERT / event.slope - 1e-9) - 1);
        const detectAt = second + (monitored ? firstAge + 1 : COMPLAINT_S);
        const train = has(alive, "pipeline") ? PIPELINE_TRAIN_S : MANUAL_TRAIN_S;
        const trigger = mod.retrain ?? "hand";
        const fixedAt =
          trigger === "nightly" ? Infinity : detectAt + (trigger === "alert" && monitored ? 0 : HUMAN_ROLLBACK_S) + train;
        drifts.push({ at: second, slope: event.slope, fixedAt });
        if (Number.isFinite(fixedAt)) (later[fixedAt] ??= []).push("The retrained model is live, and its answers are right again.");
      }
    }

    // Autoscaled units that finished booting join the fleet.
    while (booting.length && booting[0] <= second) {
      booting.shift();
      scaled++;
    }
    const scaling = valueOf(alive, "autoscale");
    if (scaling === "schedule" && spec.schedule) {
      scaled = second >= spec.schedule.from && second < spec.schedule.to ? AUTOSCALE_MAX : 0;
    }

    // How much load arrives this second.
    let factor = 1;
    const filtersBots = has(alive, "filtersBots");
    for (const event of events) {
      if (event.kind !== "spike" || second < event.at || (event.until !== undefined && second >= event.until)) continue;
      if (event.bots && filtersBots) {
        if (second === event.at) labels.push("The web firewall is dropping the bot traffic.");
        continue;
      }
      const ramp = event.ramp ?? 1;
      factor *= 1 + (event.factor - 1) * Math.min(1, (second - event.at + 1) / ramp);
    }
    const demand = spec.rate * factor;
    const backfill = events.reduce(
      (sum, e) => sum + (e.kind === "backfill" && second >= e.at && second < e.until ? e.amount : 0),
      0,
    );

    // Deploys take servers out while they restart.
    let dip = 0;
    let shadowing = false;
    for (const change of changes) {
      const age = second - change.at;
      if (change.rollout === "shadow" && age >= 0 && age < SHADOW_S) shadowing = true;
      if (change.blocked || kit.unitPart !== "server") continue;
      if (change.rollout === "all" && age === 0) dip = Infinity;
      if (change.rollout === "rolling" && age >= 0 && age < 4) dip = Math.max(dip, perUnit);
    }

    const baseUnits = alive[kit.unitPart];
    let unitCap = Math.max(0, (baseUnits + scaled) * perUnit - dip) * (shadowing ? 1 - SHADOW_COST : 1);
    const buffered = has(alive, "buffer");
    let lanes = 0;
    let hotShare = 0;
    if (buffered) {
      lanes = Object.entries(kit.effects).reduce((sum, [id, e]) => sum + (e.lanes ? e.lanes * alive[id] : 0), 0);
      unitCap = Math.min(unitCap, lanes * perUnit);
      // A hot key sends its share to one partition, which only one worker can read.
      if (!mod.evenKeys) for (const e of events) if (e.kind === "skew" && second >= e.at) hotShare = Math.max(hotShare, e.share);
      if (hotShare > 0 && lanes > 1) unitCap = Math.min(unitCap, perUnit / hotShare);
    }

    let failed = 0;
    let cause: string | undefined;
    const notes: string[] = [];
    const load: Record<string, number> = {};
    let lag = 0;
    let errorShare = 0;
    const meters: Record<string, string> = {};

    if (kit.unit === "requests") {
      // Front door, then the fleet. Without health checks, dead servers keep their share of users.
      const entryCap = tierCapacity(alive, kit.path[0]);
      const deadServers = dead[kit.unitPart] ?? 0;
      const deadShare = deadServers > 0 && !has(alive, "healthChecks") ? deadServers / (deadServers + baseUnits + scaled) : 0;
      const routed = entryCap === 0 ? 0 : demand * (1 - deadShare);
      // A cache answers its share without calling the model.
      const hit = mod.cacheHit ?? 0;
      const toFleet = routed * (1 - hit);
      const served = Math.min(toFleet, unitCap);
      const overflow = toFleet - served;
      const badModel = changes.reduce((sum, c) => sum + exposure(c, second) * c.errorRate, 0);
      const drifted = drifts.reduce(
        (sum, d) => sum + (second >= d.at && second < d.fixedAt ? Math.min(0.5, d.slope * (second - d.at + 1)) : 0),
        0,
      );
      errorShare = Math.min(1, badModel + drifted);
      failed = demand * deadShare + overflow + (served + routed * hit) * errorShare + (entryCap === 0 ? demand : 0);
      load[kit.path[0]] = entryCap === 0 ? Infinity : demand / entryCap;
      load[unitTier] = unitCap === 0 ? (toFleet > 0 ? Infinity : 0) : toFleet / unitCap;
      const per = kit.unit === "requests" ? "req/s" : "/s";
      meters[kit.path[0]] = entryCap === 0 ? "Nothing takes requests" : `${n(demand)} / ${n(entryCap)} ${per}` + (hit > 0 ? ` · ${Math.round(hit * 100)}% cached` : "");
      meters[unitTier] = `${n(toFleet)} / ${n(unitCap)} ${per} · ${n(perUnit)} each`;

      if (entryCap === 0) notes.push("Nothing is taking requests at the front door.");
      if (deadShare * demand > 0.001 * demand) notes.push(kit.deadNote ?? "The load balancer keeps sending users to the server that died.");
      if (overflow > 0.001 * demand)
        notes.push(
          dip > 0 && served < demand
            ? `The deploy restarted servers and left ${n(unitCap)} capacity for ${n(toFleet)} requests a second.`
            : `${kit.unitsGauge ?? "Servers"} overloaded: ${n(toFleet)} requests a second for ${n(unitCap)} of capacity.`,
        );
      if (shadowing && overflow > 0.001 * demand)
        notes.unshift(`The shadow run borrowed capacity, leaving ${n(unitCap)} for ${n(toFleet)} requests a second.`);
      if (drifted > 0.001)
        notes.push(`The model has drifted: ${pct(drifted)} of its answers are wrong and it hasn't been retrained yet.`);
      if (badModel > 0.001) {
        const live = changes.find((c) => c.note && exposure(c, second) > 0);
        notes.push(
          live?.note
            ? live.note.replace("{pct}", pct(badModel))
            : quality
              ? `The new model gives wrong answers to ${pct(badModel)} of requests and nobody has rolled it back yet.`
              : `The bad deploy is failing ${pct(errorShare)} of requests and nobody has rolled it back yet.`,
        );
      }
    } else {
      // Ingest, process, store. A buffer holds what workers can't take; without one it's dropped.
      const ingestCap = tierCapacity(alive, kit.path[0]);
      const arriving = Math.min(demand, ingestCap);
      failed += demand - arriving;
      const mode = mod.backfill;
      let liveCap = unitCap;
      let backfillWork = 0;
      if (backfill > 0) {
        if (mode === "live" || mode === undefined) backfillWork = backfill;
        if (mode === "pause") liveCap = 0;
        if (mode === "separate") {
          const batch = valueOf(alive, "batchCapacity") ?? 0;
          const batchAlive = Object.entries(kit.effects).some(([id, e]) => e.batchCapacity && alive[id] > 0);
          const batchDied = Object.entries(kit.effects).some(([id, e]) => e.batchCapacity && (dead[id] ?? 0) > 0);
          if (batch === 0 && !batchDied) notes.push("The backfill has nowhere to run. It needs its own batch cluster.");
          else if (batchDied && !batchAlive && !has(alive, "orchestrator"))
            notes.push("The backfill job crashed halfway and nothing restarted it, so most days are still wrong.");
          else if (batch > 0 && batch < backfill)
            notes.push(`The backfill needs ${n(backfill)} events a second, but the batch cluster recomputes ${n(batch)}.`);
        }
      }
      const incoming = arriving + backfillWork;
      let processed: number;
      if (buffered) {
        backlog += incoming;
        processed = Math.min(backlog, liveCap);
        backlog -= processed;
      } else {
        processed = Math.min(incoming, liveCap);
        failed += (incoming - processed) * (arriving / Math.max(incoming, 1));
      }
      lag = (liveCap > 0 ? backlog / liveCap : backlog > 0 ? Infinity : 0) + lagFloor;
      if (!buffered && incoming > liveCap + 0.001)
        notes.push(`Workers can't keep up and nothing holds the overflow: ${n(incoming - liveCap)} events a second are lost.`);
      if (buffered && hotShare > 0 && lanes > 1 && incoming > liveCap + 0.001)
        notes.push(
          `One key sends ${Math.round(hotShare * 100)}% of events to a single partition, and one worker reads it at ${n(perUnit)} a second.`,
        );

      const storeCap = tierCapacity(alive, kit.path[2]);
      const storeLoad =
        processed * storeWriteFactor + (spec.queries ?? 0) * (mod.scanCost ?? spec.scanCost ?? 0) * scanFactor * (valueOf(alive, "scanFactor") ?? 1);
      const storeOver = storeCap === 0 ? 1 : Math.max(0, storeLoad - storeCap) / Math.max(storeLoad, 1);
      failed += arriving * storeOver;
      if (storeOver > 0.001) notes.push(`The warehouse is overloaded: ${n(storeLoad)} units of work a second for ${n(storeCap)}.`);

      for (const change of changes) {
        if (change.blocked || second < change.at || second >= change.rollbackAt) continue;
        if (change.tags.includes("bad-rows")) {
          if (mod.badRows === "halt" || mod.badRows === undefined) errorShare = 1;
        } else errorShare = Math.max(errorShare, change.errorRate);
      }
      failed += arriving * errorShare;
      if (errorShare > 0.001)
        notes.push(
          errorShare >= 1
            ? "The pipeline job crashes on the new data, so nothing gets through."
            : `${pct(errorShare)} of events fail in the pipeline.`,
        );

      load[kit.path[0]] = ingestCap === 0 ? Infinity : demand / ingestCap;
      load[unitTier] = liveCap === 0 ? (incoming > 0 ? Infinity : 0) : (buffered ? processed + backlog : incoming) / liveCap;
      load[kit.path[2]] = storeCap === 0 ? Infinity : storeLoad / storeCap;
      meters[kit.path[0]] =
        `${n(demand)} / ${n(ingestCap)} events/s` + (buffered ? ` · ${lanes} partition${lanes === 1 ? "" : "s"}` : "") + (backlog > 0 ? ` · ${n(backlog)} waiting` : "");
      meters[unitTier] =
        `${n(incoming)} / ${n(liveCap)} events/s` + (hotShare > 0 && lanes > 1 ? ` · hot partition ${Math.round(hotShare * 100)}%` : "");
      meters[kit.path[2]] = `${n(storeLoad)} / ${n(storeCap)} work/s`;
    }

    const failShare = demand === 0 ? 0 : Math.min(1, failed / demand);
    used += failShare;

    // Autoscaling decides now, and new units join after they boot.
    if (scaling === "requests") {
      const target = Math.min(AUTOSCALE_MAX, Math.max(0, Math.ceil(demand / (perUnit * 0.8)) - baseUnits));
      const coming = scaled + booting.length;
      if (target > coming) for (let i = coming; i < target; i++) booting.push(second + (has(alive, "warm") ? 1 : 3));
      else if (target < scaled) scaled = target;
    } else if (scaling === "cpu") {
      hotStreak = load[unitTier] > 0.8 ? hotStreak + 1 : 0;
      if (hotStreak >= 3 && scaled + booting.length < AUTOSCALE_MAX) booting.push(second + (has(alive, "warm") ? 1 : 3));
    }

    if (failedAt === undefined) {
      if (breach && second >= breach.at) cause = breach.text;
      else if (mod.flaw && second >= flawAt && used > budget + 1e-9) cause = mod.flaw;
      else if (used > budget + 1e-9) cause = notes[0] ?? "The error budget ran out.";
      else if (spec.maxLagS !== undefined && lag > spec.maxLagS)
        cause = !Number.isFinite(lag)
          ? `Live data has stopped flowing. The goal is at most ${spec.maxLagS} seconds behind.`
          : lag > 3600
            ? `The dashboard is ${lag >= 86400 ? "a day" : "hours"} behind. The goal is ${spec.maxLagS} seconds.`
            : `${notes.find((note) => note.startsWith("One key")) ?? ""} The data is ${Math.round(lag)} seconds behind. The goal is ${spec.maxLagS}.`.trim();
      else if (kit.unit === "events" && notes.some((note) => note.startsWith("The backfill"))) cause = notes.find((note) => note.startsWith("The backfill"));
      else if (mod.flaw && second >= flawAt) cause = mod.flaw;
      if (cause) {
        failedAt = second;
        firstCause = cause;
      }
    } else cause = firstCause;

    const state: Record<string, TierState> = {};
    for (const tier of kit.tiers) {
      const present = Object.keys(kit.parts).some((id) => kit.parts[id].tier === tier.id && alive[id] > 0) ||
        level.slots.some((slot) => slot.tier === tier.id && open.includes(slot.id) && board.choices[slot.id]);
      state[tier.id] = tier.lane === "control" ? (present ? "ok" : "missing") : stateOf(load[tier.id] ?? 0, present || tier.id === unitTier && scaled > 0);
      if (tier.lane === "traffic" && errorShare > 0.05 && tier.id === unitTier) state[tier.id] = "over";
    }
    if (breach && second >= breach.at) state[unitTier] = "over";

    const gauges: Gauge[] =
      kit.unit === "requests"
        ? [
            { label: quality ? "Failed or wrong" : "Errors", value: pct(failShare), bad: failShare > 0.001 },
            { label: kit.unitsGauge ?? "Servers", value: `${baseUnits + scaled}${booting.length ? ` +${booting.length}` : ""}` },
          ]
        : [
            { label: "Behind", value: Number.isFinite(lag) ? (lag > 3600 ? ">1 h" : `${Math.round(lag)} s`) : "∞", bad: spec.maxLagS !== undefined && lag > spec.maxLagS },
            { label: "Lost", value: pct(failShare), bad: failShare > 0.001 },
          ];

    frames.push({
      second,
      ok: failedAt === undefined,
      state,
      alive: { ...alive, [kit.unitPart]: baseUnits + scaled },
      gauges,
      meters,
      health: Math.max(0, 1 - used / budget),
      failing: failShare,
      event: labels.join(" ") || undefined,
      cause: failedAt === undefined ? (failShare > 0.001 ? notes[0] : undefined) : cause,
    });
  }

  return { frames, passed: failedAt === undefined, failedAt, cause: firstCause };
}
