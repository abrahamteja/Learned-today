import { describe, expect, it } from "vitest";
import { kitFor, runWave } from "@/game/play";
import { storyKit } from "@/game/story-kit";
import type { StoryLevel } from "@/game/level";
import type { Board } from "@/game/types";
import { parBuilds } from "../worlds/par-builds";
import { chapters, storyLevels } from "./index";

const right = (level: StoryLevel): Board => ({
  bought: { ...parBuilds[level.id] },
  choices: Object.fromEntries(level.slots.map((s) => [s.id, s.options.find((o) => o.correct)!.id])),
});

describe("story mode", () => {
  it("has 20 levels: a fast foundations chapter, then deep dives, ending in a boss", () => {
    expect(storyLevels.map((l) => l.number)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(chapters.map((c) => c.number)).toEqual([1, 2, 3, 4, 5]);
    expect(chapters.map((c) => storyLevels.filter((l) => l.chapter === c.number).length)).toEqual([7, 4, 2, 3, 4]);
    // Chapters run in order: no level of a later chapter comes before an earlier one's.
    expect(storyLevels.map((l) => l.chapter)).toEqual([...storyLevels.map((l) => l.chapter)].sort((a, b) => a - b));
    expect(storyLevels.at(-1)?.boss).toBe(true);
    expect(storyLevels.filter((l) => l.boss)).toHaveLength(1);
  });

  it("covers the foundations in the first chapter: DNS, servers, load balancer, CDN, cache, replicas, queue, failover", () => {
    const first = storyLevels.filter((l) => l.chapter === 1);
    const built = new Set(first.flatMap((l) => Object.keys(parBuilds[l.id])));
    for (const id of ["dns", "server", "db", "lb", "cdn", "cache", "replica", "queue", "worker", "standby"]) expect(built, id).toContain(id);
  });

  it("starts on an empty canvas as a monolith and ends as many services", () => {
    const first = storyLevels[0];
    expect(first.start).toEqual({});
    expect(parBuilds[first.id]).toMatchObject({ dns: 1, server: 1, db: 1 });
    expect(first.spec.services ?? []).toHaveLength(0);
    const last = storyLevels.at(-1)!;
    expect(last.spec.services?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it("opens each level with the last level's leanest build already on the board", () => {
    for (let i = 1; i < storyLevels.length; i++) {
      const before = storyLevels[i - 1];
      const expected = { ...before.start };
      for (const [id, n] of Object.entries(parBuilds[before.id])) expected[id] = (expected[id] ?? 0) + n;
      expect(storyLevels[i].start, storyLevels[i].id).toEqual(expected);
    }
  });

  it("wants security, logs and alerts, and backups before the first customer", () => {
    expect(storyLevels[0].musts).toEqual(expect.arrayContaining(["tls", "logs", "alerts", "backups"]));
    const kit = kitFor(storyLevels[0]);
    const lanes = storyLevels[0].musts.map((id) => kit.parts[id].tier);
    expect(new Set(lanes)).toEqual(new Set(["secure", "watch", "keep"]));
  });

  for (const level of storyLevels) {
    it(`${level.id}: the reviewer fails a design missing any part it asks for`, () => {
      const kit = kitFor(level);
      for (const id of level.musts) {
        expect(kit.parts[id], id).toBeDefined();
        expect(storyKit.review[id], `${id} has a reviewer note`).toBeTruthy();
        const board = right(level);
        const without = { ...board, bought: { ...board.bought, [id]: 0 } };
        // A part bought on an earlier level is already on the board and can't be taken away.
        if ((level.start[id] ?? 0) > 0) continue;
        const run = runWave(level, without, 0);
        expect(run.passed, id).toBe(false);
        expect(run.cause, id).toMatch(/^Reviewer: [a-z]/);
        expect(run.cause, id).not.toContain("undefined");
      }
    });
  }

  it("keeps a design choice made on an earlier level", () => {
    const deploys = storyLevels.find((l) => l.title === "Fifty deploys a day")!;
    const canary = storyLevels.find((l) => l.number === deploys.number + 1)!;
    expect(canary.spec.carried?.rollout).toBe("canary");
  });
});
