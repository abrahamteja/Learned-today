import { describe, expect, it } from "vitest";
import { fixtureLevel } from "./fixture";
import { parseLevel } from "./level";

const clone = () => structuredClone(fixtureLevel);

describe("parseLevel", () => {
  it("accepts a complete level and fills in defaults", () => {
    const input = clone();
    delete input.clues[0].minutes;
    const level = parseLevel(input);
    expect(level.clues[0].minutes).toBe(1);
  });

  it("rejects a level with no fix", () => {
    const input = clone();
    input.actions = input.actions.filter((a) => a.outcome !== "fixes");
    expect(() => parseLevel(input)).toThrow(/at least one action must fix the incident/);
  });

  it("rejects a level where every action fixes it", () => {
    const input = clone();
    input.actions = input.actions.map((a) => ({ ...a, outcome: "fixes" as const }));
    expect(() => parseLevel(input)).toThrow(/wrong or partial choice/);
  });

  it("rejects duplicate clue and action ids", () => {
    const input = clone();
    input.clues[1].id = input.clues[0].id;
    input.actions[1].id = input.actions[0].id;
    expect(() => parseLevel(input)).toThrow(/duplicate clue id "disk-graph"[\s\S]*duplicate action id "restart"/);
  });

  it("names the level and the field in the error", () => {
    const input = clone();
    input.alert.title = "";
    expect(() => parseLevel(input)).toThrow(/Invalid level "test-disk-full":\n- alert.title/);
  });

  it("rejects ids that are not url-safe", () => {
    const input = clone();
    input.id = "Disk Full";
    expect(() => parseLevel(input)).toThrow(/lowercase letters, digits and dashes/);
  });

  it("needs exactly one right diagnosis", () => {
    const input = clone();
    input.diagnosis.options[1].correct = true;
    expect(() => parseLevel(input)).toThrow(/diagnosis.options: exactly one answer must be correct, found 2/);
  });

  it("needs as many right prevention answers as it asks for, and at least one wrong one", () => {
    const input = clone();
    input.prevention.pick = 1;
    expect(() => parseLevel(input)).toThrow(/pick is 1 but 2 answers are correct/);
    const all = clone();
    all.prevention.pick = 3;
    all.prevention.options[2].correct = true;
    expect(() => parseLevel(all)).toThrow(/pick must leave at least one wrong answer/);
  });

  it("needs an insight on every clue and a reason on every action", () => {
    const input = clone() as Record<string, unknown> & typeof fixtureLevel;
    delete (input.clues[0] as Partial<(typeof input.clues)[0]>).insight;
    delete (input.actions[0] as Partial<(typeof input.actions)[0]>).why;
    expect(() => parseLevel(input)).toThrow(/clues.0.insight[\s\S]*actions.0.why/);
  });
});
