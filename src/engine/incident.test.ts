import { describe, expect, it } from "vitest";
import { fixtureLevel } from "./fixture";
import { actionEffect, answerDiagnosis, answerPrevention, isDebriefDone, readClue, scoreIncident, startIncident, takeAction, type IncidentState } from "./incident";
import { parseLevel } from "./level";

const level = parseLevel(fixtureLevel);

describe("startIncident", () => {
  it("opens the incident at the level's starting health", () => {
    const state = startIncident(level);
    expect(state).toMatchObject({ levelId: "test-disk-full", minutes: 0, health: 60, status: "active" });
    expect(state.events).toEqual([{ minute: 0, kind: "alert", text: "Disk 98% full on api-1" }]);
  });
});

describe("readClue", () => {
  it("costs time and health", () => {
    const state = readClue(level, startIncident(level), "big-files");
    expect(state.minutes).toBe(3);
    expect(state.health).toBe(54);
    expect(state.cluesRead).toEqual(["big-files"]);
  });

  it("is free to read the same clue again", () => {
    const once = readClue(level, startIncident(level), "disk-graph");
    expect(readClue(level, once, "disk-graph")).toBe(once);
  });

  it("does not change the state it was given", () => {
    const start = startIncident(level);
    readClue(level, start, "disk-graph");
    expect(start.minutes).toBe(0);
    expect(start.cluesRead).toEqual([]);
  });

  it("throws on an unknown clue", () => {
    expect(() => readClue(level, startIncident(level), "nope")).toThrow(/Unknown clue "nope"/);
  });
});

describe("takeAction", () => {
  it("resolves the incident with the right fix", () => {
    let state = startIncident(level);
    state = readClue(level, state, "big-files");
    state = takeAction(level, state, "rotate-logs");
    expect(state.status).toBe("resolved");
    expect(state.minutes).toBe(6);
    expect(state.health).toBe(88);
    expect(state.events.at(-1)).toEqual({ minute: 6, kind: "resolved", text: "Incident resolved." });
  });

  it("wastes time on an action that does nothing", () => {
    const state = takeAction(level, startIncident(level), "restart");
    expect(state).toMatchObject({ status: "active", minutes: 4, health: 52 });
  });

  it("takes the system down when health runs out", () => {
    let state = takeAction(level, startIncident(level), "delete-db");
    expect(state).toMatchObject({ status: "active", health: 8 });
    state = takeAction(level, state, "restart");
    expect(state.status).toBe("down");
    expect(state.health).toBe(0);
    expect(state.events.at(-1)?.kind).toBe("down");
  });

  it("does nothing once the incident is over", () => {
    const resolved = takeAction(level, startIncident(level), "rotate-logs");
    expect(takeAction(level, resolved, "restart")).toBe(resolved);
    expect(readClue(level, resolved, "disk-graph")).toBe(resolved);
  });

  it("does not repeat an action", () => {
    const once = takeAction(level, startIncident(level), "restart");
    expect(takeAction(level, once, "restart")).toBe(once);
  });

  it("goes down if health runs out before the fix lands", () => {
    const tired = parseLevel({ ...fixtureLevel, startingHealth: 10 });
    const state = takeAction(tired, startIncident(tired), "rotate-logs");
    expect(state.status).toBe("resolved");
    const worse = parseLevel({ ...fixtureLevel, startingHealth: 5, healthLossPerMinute: 30 });
    expect(takeAction(worse, startIncident(worse), "rotate-logs").status).toBe("down");
  });

  it("refuses a run that belongs to another level", () => {
    const other = parseLevel({ ...fixtureLevel, id: "other-level" });
    expect(() => takeAction(other, startIncident(level), "restart")).toThrow(/This run is for "test-disk-full"/);
  });
});

describe("multi-step fixes", () => {
  const steps = parseLevel({
    ...fixtureLevel,
    actions: [
      ...fixtureLevel.actions.filter((a) => a.outcome !== "fixes"),
      { id: "fence", label: "Fence", minutes: 1, outcome: "helps", health: 5, feedback: "Fenced.", why: "First." },
      { id: "scale", label: "Scale", minutes: 1, outcome: "helps", health: 5, feedback: "Scaled.", why: "Capacity." },
      {
        id: "promote",
        label: "Promote",
        minutes: 1,
        outcome: "helps",
        health: 10,
        feedback: "Promoted.",
        why: "Safe now.",
        needs: ["fence"],
        otherwise: { outcome: "harms", health: -20, feedback: "Two primaries.", why: "Fence first." },
      },
    ],
    resolvedWhen: [["fence", "scale", "promote"]],
  });

  it("resolves once every action in a set is taken, in any order", () => {
    let state = startIncident(steps);
    state = takeAction(steps, state, "scale");
    state = takeAction(steps, state, "fence");
    expect(state.status).toBe("active");
    state = takeAction(steps, state, "promote");
    expect(state.status).toBe("resolved");
  });

  it("uses the otherwise effect when an action comes before what it needs", () => {
    let state = takeAction(steps, startIncident(steps), "promote");
    expect(state.health).toBe(60 - 2 - 20);
    expect(actionEffect(steps, state, "promote").outcome).toBe("harms");
    expect(state.events.at(-1)?.text).toBe("Promote: Two primaries.");
    state = takeAction(steps, state, "fence");
    // Judged by what came before it, so it stays a mistake in the record.
    expect(actionEffect(steps, state, "promote").outcome).toBe("harms");
  });

  it("counts an early action as a miss but still lets the player recover", () => {
    let state = takeAction(steps, startIncident(steps), "promote");
    state = takeAction(steps, state, "fence");
    state = takeAction(steps, state, "scale");
    expect(state.status).toBe("resolved");
    state = answerPrevention(steps, answerDiagnosis(steps, state, "logs"), ["rotate", "alert-rate"]);
    expect(scoreIncident(steps, state).precision).toBe(5);
  });

  it("checks that sets and needs name real actions", () => {
    expect(() => parseLevel({ ...fixtureLevel, resolvedWhen: [["restart", "nope"]] })).toThrow(/resolvedWhen.0: unknown action "nope"/);
    const needy = structuredClone(fixtureLevel);
    needy.actions[0].needs = ["restart"];
    expect(() => parseLevel(needy)).toThrow(/"restart" is not another action[\s\S]*say what happens when this is done too early/);
  });
});

describe("debrief", () => {
  const resolved = () => takeAction(level, startIncident(level), "rotate-logs");

  it("waits until the incident is over", () => {
    const open = startIncident(level);
    expect(answerDiagnosis(level, open, "logs")).toBe(open);
  });

  it("takes one diagnosis, then the prevention picks", () => {
    let state = answerDiagnosis(level, resolved(), "db");
    expect(state.diagnosis).toBe("db");
    expect(answerDiagnosis(level, state, "logs").diagnosis).toBe("db");
    expect(isDebriefDone(state)).toBe(false);
    state = answerPrevention(level, state, ["rotate", "bigger-disk"]);
    expect(state.prevention).toEqual(["rotate", "bigger-disk"]);
    expect(isDebriefDone(state)).toBe(true);
  });

  it("asks for the diagnosis before prevention", () => {
    const state = resolved();
    expect(answerPrevention(level, state, ["rotate", "alert-rate"])).toBe(state);
  });

  it("needs exactly the number of picks the level asks for", () => {
    const state = answerDiagnosis(level, resolved(), "logs");
    expect(() => answerPrevention(level, state, ["rotate"])).toThrow(/exactly 2/);
    expect(() => answerPrevention(level, state, ["rotate", "rotate"])).toThrow(/exactly 2/);
  });

  it("throws on unknown answers", () => {
    expect(() => answerDiagnosis(level, resolved(), "nope")).toThrow(/Unknown diagnosis "nope"/);
    const state = answerDiagnosis(level, resolved(), "logs");
    expect(() => answerPrevention(level, state, ["rotate", "nope"])).toThrow(/Unknown prevention "nope"/);
  });
});

describe("scoreIncident", () => {
  const debrief = (state: IncidentState, diagnosis: string, prevention: string[]) =>
    answerPrevention(level, answerDiagnosis(level, state, diagnosis), prevention);

  it("gives full marks for a fast, clean fix and the right answers", () => {
    let state = readClue(level, startIncident(level), "big-files");
    state = takeAction(level, state, "rotate-logs");
    state = debrief(state, "logs", ["rotate", "alert-rate"]);
    expect(scoreIncident(level, state)).toEqual({ total: 100, resolved: 30, speed: 20, precision: 10, diagnosis: 25, prevention: 15, stars: 3 });
  });

  it("takes points off for slow work, wrong moves and wrong answers", () => {
    let state = startIncident(level);
    state = readClue(level, state, "disk-graph");
    state = readClue(level, state, "big-files");
    state = takeAction(level, state, "restart");
    state = takeAction(level, state, "rotate-logs");
    state = debrief(state, "db", ["rotate", "bigger-disk"]);
    // 12 minutes against a par of 10, one wasted action, the wrong cause and one of two fixes.
    expect(scoreIncident(level, state)).toEqual({ total: 59, resolved: 30, speed: 16, precision: 5, diagnosis: 0, prevention: 8, stars: 1 });
  });

  it("can't reach three stars by fixing it without understanding it", () => {
    const state = debrief(takeAction(level, startIncident(level), "rotate-logs"), "tmp", ["rotate", "alert-rate"]);
    expect(scoreIncident(level, state).stars).toBe(2);
  });

  it("scores nothing for the response once it goes down, but still counts the debrief", () => {
    expect(scoreIncident(level, startIncident(level)).total).toBe(0);
    let down = takeAction(level, startIncident(level), "delete-db");
    down = takeAction(level, down, "restart");
    expect(down.status).toBe("down");
    expect(scoreIncident(level, down)).toMatchObject({ total: 0, stars: 0 });
    down = debrief(down, "logs", ["rotate", "alert-rate"]);
    expect(scoreIncident(level, down)).toEqual({ total: 40, resolved: 0, speed: 0, precision: 0, diagnosis: 25, prevention: 15, stars: 0 });
  });
});
