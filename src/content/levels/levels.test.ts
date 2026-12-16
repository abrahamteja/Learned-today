import { describe, expect, it } from "vitest";
import { getZone, zones } from "@/content/zones";
import { levels } from ".";

describe("level files", () => {
  it("match an entry on the level map", () => {
    for (const level of levels) {
      const entry = getZone(level.zone)?.levels.find((l) => l.id === level.id);
      expect(entry, `${level.id} is missing from the map`).toBeDefined();
      expect(entry?.tier).toBe(level.tier);
    }
  });

  it("exist for every level the map calls playable", () => {
    const files = new Set(levels.map((level) => level.id));
    for (const zone of zones) {
      for (const level of zone.levels.filter((l) => l.status === "playable")) {
        expect(files.has(level.id), `${level.id} is playable but has no file`).toBe(true);
      }
    }
  });
});

describe("every level", () => {
  it("can still be fixed after reading every clue, by taking the helpful actions and then a fix", async () => {
    const { readClue, startIncident, takeAction } = await import("@/engine/incident");
    for (const level of levels) {
      let state = startIncident(level);
      for (const clue of level.clues) state = readClue(level, state, clue.id);
      expect(state.status, `${level.id}: down before any action`).toBe("active");
      for (const action of level.actions.filter((a) => a.outcome === "helps")) state = takeAction(level, state, action.id);
      const fix = level.actions.filter((a) => a.outcome === "fixes").sort((a, b) => a.minutes - b.minutes)[0];
      if (fix) state = takeAction(level, state, fix.id);
      expect(state.status, `${level.id}: should be resolved`).toBe("resolved");
    }
  });

  it("has a par time the quickest fix can beat", () => {
    for (const level of levels) {
      const minutes = (id: string) => level.actions.find((a) => a.id === id)!.minutes;
      const options = [
        ...level.actions.filter((a) => a.outcome === "fixes").map((a) => a.minutes),
        ...level.resolvedWhen.map((set) => set.reduce((sum, id) => sum + minutes(id), 0)),
      ];
      expect(Math.min(...options), level.id).toBeLessThanOrEqual(level.parMinutes);
    }
  });

  it("can't be fixed by an action that does nothing or makes it worse", () => {
    for (const level of levels) {
      for (const set of level.resolvedWhen) {
        for (const id of set) {
          const action = level.actions.find((a) => a.id === id)!;
          expect(["helps", "fixes"], `${level.id}: ${id}`).toContain(action.outcome);
        }
      }
    }
  });

  it("has a clue for every right answer to point at, and wrong answers worth considering", () => {
    for (const level of levels) {
      expect(level.clues.length, level.id).toBeGreaterThanOrEqual(6);
      expect(level.actions.filter((a) => a.outcome === "nothing" || a.outcome === "harms").length, level.id).toBeGreaterThanOrEqual(2);
      expect(level.diagnosis.options.length, level.id).toBeGreaterThanOrEqual(4);
    }
  });
});
