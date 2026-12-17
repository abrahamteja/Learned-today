import { describe, expect, it } from "vitest";
import { runFlow, type FlowEvent, type FlowLevelInput } from "./flow";
import { dataKit, devopsKit } from "./kits";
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
