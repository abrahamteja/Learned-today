import { describe, expect, it } from "vitest";
import { runFlow, type FlowEvent, type FlowLevelInput } from "./flow";
import { aiKit, dataKit, devopsKit, mlKit, secKit } from "./kits";
import { RUN_SECONDS } from "./types";

const web: FlowLevelInput = { spec: { kit: "devops", rate: 3000, sloPct: 99.5, rollout: "canary" }, start: { lb: 1, server: 4 }, slots: [] };
const pipe: FlowLevelInput = { spec: { kit: "data", rate: 3000, sloPct: 99.9, maxLagS: 30 }, start: { collector: 1, worker: 4, warehouse: 1 }, slots: [] };
const board = (bought: Record<string, number> = {}) => ({ bought, choices: {} });
const run = (level: FlowLevelInput, events: FlowEvent[], bought: Record<string, number> = {}) =>
  runFlow(level.spec.kit === "devops" ? devopsKit : dataKit, level, board(bought), [], events);
const bad = (errorRate: number, tags = ["prod"]): FlowEvent => ({ at: 5, kind: "change", tags, errorRate, label: "deploy" });

describe("runFlow for services", () => {
  it("runs for a fixed number of seconds and holds when there's room", () => {
    const result = run(web, []);
    expect(result.frames).toHaveLength(RUN_SECONDS);
    expect(result.passed).toBe(true);
    expect(result.frames[0].health).toBe(1);
  });

  it("spends the error budget on overload and says why", () => {
    const result = run(web, [{ at: 3, kind: "spike", factor: 2, label: "spike" }]);
    expect(result.passed).toBe(false);
    expect(result.failedAt).toBe(3);
    expect(result.cause).toBe("Servers overloaded: 6,000 requests a second for 4,000 of capacity.");
    expect(result.frames[3].event).toBe("spike");
  });

  it("keeps routing to a dead server until health checks are added", () => {
    const kill: FlowEvent = { at: 5, kind: "kill", part: "server", label: "dead" };
    const level = { ...web, spec: { ...web.spec, rate: 2000 } };
    expect(run(level, [kill]).cause).toContain("server that died");
    expect(run(level, [kill], { health: 1 }).passed).toBe(true);
  });

  it("limits a bad canary to 5% and stops it widening once alerts fire", () => {
    const quiet = run(web, [bad(0.4)]);
    expect(quiet.passed).toBe(false);
    const watched = run(web, [bad(0.4)], { alerts: 1 });
    expect(watched.passed).toBe(true);
    expect(watched.frames[6].failing).toBeCloseTo(0.02);
  });

  it("stops a change at a gate that catches its tag", () => {
    const result = run(web, [bad(1, ["config"])], { staging: 1 });
    expect(result.passed).toBe(true);
    expect(result.frames[5].event).toContain("Staging stopped it");
  });

  it("dips capacity when every server restarts at once", () => {
    const level = { ...web, spec: { ...web.spec, rollout: "all" as const } };
    const result = run(level, [bad(0)]);
    expect(result.failedAt).toBe(5);
    expect(result.cause).toContain("left 0 capacity");
  });
});

describe("runFlow for pipelines", () => {
  it("drops overflow without a buffer and holds it with Kafka", () => {
    const spike: FlowEvent = { at: 5, kind: "spike", factor: 2, until: 10, label: "burst" };
    expect(run(pipe, [spike]).cause).toContain("events a second are lost");
    const buffered = run(pipe, [spike], { kafka: 1, partition: 3 });
    expect(buffered.passed).toBe(true);
    expect(buffered.frames[9].gauges[0].value).toBe("8 s");
  });

  it("caps parallel workers at the number of partitions", () => {
    const result = run(pipe, [], { kafka: 1 });
    expect(result.passed).toBe(false);
    expect(result.cause).toMatch(/seconds behind/);
  });

  it("fails a flaw from the wave's first surprise", () => {
    const slot = {
      id: "s",
      label: "S",
      tier: "process",
      question: "",
      options: [{ id: "x", name: "X", icon: "", cost: 0, blurb: "", why: "", mod: { flaw: "Counted twice." } }],
    };
    const result = runFlow(dataKit, { ...pipe, slots: [slot] }, { bought: {}, choices: { s: "x" } }, ["s"], [
      { at: 7, kind: "kill", part: "worker", label: "" },
    ]);
    expect(result.failedAt).toBe(7);
    expect(result.cause).toBe("Counted twice.");
  });
});

describe("runFlow for models", () => {
  const model: FlowLevelInput = { spec: { kit: "ml", rate: 3000, sloPct: 99, rollout: "all" }, start: { gateway: 1, replica: 3 }, slots: [] };
  const runModel = (level: FlowLevelInput, events: FlowEvent[], bought: Record<string, number> = {}) =>
    runFlow(mlKit, level, board(bought), [], events);
  const wrong: FlowEvent = { at: 5, kind: "change", tags: ["model"], errorRate: 0.12, silent: true, label: "model" };

  it("only notices a model's wrong answers with a quality monitor, not error alerts", () => {
    expect(runModel(model, [wrong]).cause).toBe("The new model gives wrong answers to 12% of requests and nobody has rolled it back yet.");
    expect(runModel(model, [wrong], { monitor: 1, rollback: 1 }).passed).toBe(true);
  });

  it("can't roll back fast without a saved version", () => {
    const unsaved = { ...model, spec: { ...model.spec, rollbackS: 12 } };
    expect(runModel(unsaved, [wrong], { monitor: 1, rollback: 1 }).passed).toBe(false);
  });

  it("keeps a bad model out of production in shadow, at a cost in capacity", () => {
    const shadow = { ...model, spec: { ...model.spec, rollout: "shadow" as const } };
    const result = runModel(shadow, [{ ...wrong, errorRate: 0.5 }]);
    expect(result.passed).toBe(false);
    expect(result.cause).toBe("The shadow run borrowed capacity, leaving 2,400 for 3,000 requests a second.");
    const roomy = runModel(shadow, [{ ...wrong, errorRate: 0.5 }], { replica: 1 });
    expect(roomy.passed).toBe(true);
    expect(roomy.frames[10].event).toContain("never went live");
  });

  it("retrains a drifting model, sooner with a monitor and a pipeline", () => {
    const drift: FlowEvent = { at: 5, kind: "drift", slope: 0.01, label: "drift" };
    const auto = { ...model, slots: [] };
    expect(runModel(auto, [drift]).passed).toBe(false);
    const result = runFlow(mlKit, model, { bought: { monitor: 1, pipeline: 1 }, choices: {} }, [], [drift]);
    expect(result.passed).toBe(false);
    const alerted: FlowLevelInput = {
      ...model,
      slots: [{ id: "retrain", label: "Retraining", tier: "train", question: "?", options: [{ id: "alert", name: "On alert", icon: "🔔", cost: 0, blurb: "", why: "", mod: { retrain: "alert" } }] }],
    };
    const fixed = runFlow(mlKit, alerted, { bought: { monitor: 1, pipeline: 1 }, choices: { retrain: "alert" } }, ["retrain"], [drift]);
    expect(fixed.passed).toBe(true);
    expect(fixed.frames[10].event).toContain("retrained model is live");
  });
});

describe("runFlow for AI apps", () => {
  const app: FlowLevelInput = {
    spec: { kit: "ai", rate: 1800, sloPct: 99 },
    start: { gateway: 1, llm: 2 },
    slots: [
      {
        id: "cache",
        label: "Cache",
        tier: "entry",
        question: "?",
        options: [{ id: "half", name: "Half", icon: "🧠", cost: 0, blurb: "", why: "", mod: { cacheHit: 0.5 } }],
      },
    ],
  };
  const spike: FlowEvent = { at: 3, kind: "spike", factor: 2, label: "spike" };

  it("lets a cache answer its share without calling the model", () => {
    expect(runFlow(aiKit, app, board(), [], [spike]).cause).toBe("Endpoints overloaded: 3,600 requests a second for 2,000 of capacity.");
    expect(runFlow(aiKit, app, { bought: {}, choices: { cache: "half" } }, ["cache"], [spike]).passed).toBe(true);
  });

  it("explains wrong answers in the change's own words", () => {
    const madeUp: FlowEvent = { at: 5, kind: "change", tags: ["x"], errorRate: 0.4, silent: true, note: "The bot makes up {pct} of answers.", label: "x" };
    expect(runFlow(aiKit, app, board(), [], [madeUp]).cause).toBe("The bot makes up 40% of answers.");
  });
});

describe("runFlow for security", () => {
  const site: FlowLevelInput = { spec: { kit: "sec", rate: 2000, sloPct: 99 }, start: { lb: 1, server: 2 }, slots: [] };
  const runSite = (events: FlowEvent[], bought: Record<string, number> = {}) => runFlow(secKit, site, board(bought), [], events);
  const phish: FlowEvent = { at: 5, kind: "attack", tags: ["phish"], breach: "They got in.", label: "phish" };

  it("fails the run on a breach, even with healthy servers", () => {
    const result = runSite([phish]);
    expect(result.failedAt).toBe(5);
    expect(result.cause).toBe("They got in.");
  });

  it("stops an attack with a part whose gate matches", () => {
    const result = runSite([phish], { fido: 1 });
    expect(result.passed).toBe(true);
    expect(result.frames[5].event).toContain("security key");
  });

  it("drops bot floods at the web firewall", () => {
    const bots: FlowEvent = { at: 3, kind: "spike", factor: 5, bots: true, label: "bots" };
    expect(runSite([bots]).passed).toBe(false);
    expect(runSite([bots], { waf: 1 }).passed).toBe(true);
  });
});

describe("runFlow numbers and partition keys", () => {
  it("shows each tier's load against its capacity", () => {
    const frame = run(web, []).frames[0];
    expect(frame.meters).toMatchObject({ entry: "3,000 / 50,000 req/s", fleet: "3,000 / 4,000 req/s · 1,000 each" });
    expect(run(pipe, []).frames[0].meters).toMatchObject({ ingest: "3,000 / 20,000 events/s", process: "3,000 / 4,000 events/s" });
  });

  it("piles a hot key onto one partition unless the key spreads events evenly", () => {
    const logged: FlowLevelInput = { ...pipe, spec: { ...pipe.spec, rate: 4000, maxLagS: 20 }, start: { ...pipe.start, kafka: 1, partition: 3 } };
    // 4 partitions, 4 workers: 4,000 a second, until one key sends 45% to one partition and one worker.
    const skew: FlowEvent = { at: 5, kind: "skew", share: 0.45, label: "partner" };
    const hot = run(logged, [skew]);
    expect(hot.passed).toBe(false);
    expect(hot.cause).toMatch(/^One key sends 45% of events to a single partition/);
    expect(hot.frames[6].meters?.process).toContain("hot partition 45%");
    const even = runFlow(dataKit, { ...logged, slots: [{ id: "key", label: "Key", tier: "ingest", question: "?", options: [{ id: "user", name: "User", icon: "👤", cost: 0, blurb: "", why: "", correct: true, mod: { evenKeys: true } }] }] }, { bought: {}, choices: { key: "user" } }, ["key"], [skew]);
    expect(even.passed).toBe(true);
  });
});
