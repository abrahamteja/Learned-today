import { describe, expect, it } from "vitest";
import { storyLevels } from "@/content/story";
import { parBuilds } from "@/content/worlds/par-builds";
import { boardOf, carryOver, putIn, setKind, unplace, worksIn, type Canvas } from "./canvas";
import { KINDS, KIND_OF, kindOn } from "./kinds";
import type { StoryLevel } from "./level";
import { runWave } from "./play";
import { storyKit } from "./story-kit";

const levelOf = (number: number) => storyLevels.find((l) => l.number === number)!;
const right = (level: StoryLevel) => Object.fromEntries(level.slots.map((s) => [s.id, s.options.find((o) => o.correct)!.id]));
/** The level's leanest build, every part in its usual place. */
const lean = (level: StoryLevel): Canvas => {
  const counts = { ...level.start };
  for (const [id, n] of Object.entries(parBuilds[level.id])) counts[id] = (counts[id] ?? 0) + n;
  return boardOf(counts);
};
const play = (level: StoryLevel, canvas: Canvas, wave = 0, choices = right(level)) => runWave(level, { bought: {}, choices, canvas }, wave);

describe("the technology a part runs as", () => {
  it("names real technology, and only for parts in the story kit", () => {
    for (const [part, kinds] of Object.entries(KINDS)) {
      expect(storyKit.parts[part], part).toBeDefined();
      expect(kinds.length, part).toBeGreaterThanOrEqual(2);
      expect(new Set(kinds.map((k) => k.id)).size, part).toBe(kinds.length);
      for (const kind of kinds) expect(kind.blurb.length, kind.name).toBeLessThanOrEqual(60);
    }
    expect(KINDS.db.map((k) => k.name)).toEqual(["Postgres", "MySQL", "MongoDB", "Cassandra"]);
    expect(KINDS.lb.map((k) => k.name)).toContain("Nginx");
  });

  it("defaults to the first kind, and copies of the database run what the database runs", () => {
    const canvas = setKind(boardOf({ db: 1, replica: 1 }), "db", "mysql");
    expect(kindOn(undefined, "db")?.name).toBe("Postgres");
    expect(kindOn(canvas.kinds, "replica")?.name).toBe("MySQL");
    expect(KIND_OF.shard).toBe("db");
  });

  it("sets the kind as you put a part in, and keeps it into the next level", () => {
    const canvas = putIn(boardOf({}), "db", "db", "mongodb");
    expect(canvas.kinds).toEqual({ db: "mongodb" });
    expect(carryOver(canvas).kinds).toEqual({ db: "mongodb" });
  });

  it("holds launch day on Postgres, MySQL or MongoDB", () => {
    const level = levelOf(1);
    for (const kind of ["postgres", "mysql", "mongodb"]) expect(play(level, setKind(lean(level), "db", kind)).passed, kind).toBe(true);
  });

  it("fails Cassandra as the main database, on the database's row", () => {
    const level = levelOf(1);
    const run = play(level, setKind(lean(level), "db", "cassandra"));
    expect(run.passed).toBe(false);
    expect(run.failedAt).toBe(0);
    expect(run.cause).toMatch(/^Reviewer: checkout charges a card .* Cassandra has no multi-row transactions/);
    expect(run.where).toBe("db");
  });

  it("fails an L4 load balancer once a service is split out, unless a gateway reads the URL", () => {
    const level = levelOf(9);
    expect(level.spec.services?.length).toBeGreaterThan(0);
    expect(play(level, lean(level)).passed).toBe(true);
    const nlb = setKind(lean(level), "lb", "nlb");
    const run = play(level, nlb);
    expect(run.passed).toBe(false);
    expect(run.cause).toMatch(/AWS NLB works at L4 .* can't send checkout requests/);
    expect(run.where).toBe("entry");
    // Before anything is split out, an L4 balancer is fine.
    const level2 = levelOf(2);
    expect(play(level2, setKind(lean(level2), "lb", "nlb")).passed).toBe(true);
  });
});

describe("where a run breaks", () => {
  it("names the row of a part the reviewer wants", () => {
    const level = levelOf(1);
    const run = play(level, unplace(lean(level), "logs"));
    expect(run.cause).toMatch(/^Reviewer:/);
    expect(run.where).toBe("ops");
  });

  it("names the edge when there's no DNS, and the services when there's no app server", () => {
    const level = levelOf(1);
    expect(play(level, unplace(lean(level), "dns")).where).toBe("edge");
    expect(play(level, unplace(lean(level), "server")).where).toBe("app");
  });

  it("names the row that ran out of room", () => {
    const level = levelOf(2);
    const run = play(level, unplace(unplace(lean(level), "server"), "server"));
    expect(run.passed).toBe(false);
    expect(run.where).toBe("app");
  });
});

describe("object storage and the workflow scheduler", () => {
  it("live in the data and background parts of the flow", () => {
    expect(worksIn("objstore")).toEqual(["db", "jobs"]);
    expect(worksIn("scheduler")).toEqual(["jobs"]);
  });

  it("load the warehouse with a DAG: it works with both on the board, but costs more than streaming", () => {
    const level = levelOf(12);
    const wave = level.waves.findIndex((w) => w.opens?.includes("feed"));
    const dag = { ...right(level), feed: "dag" };
    const without = play(level, lean(level), wave, dag);
    expect(without.passed).toBe(false);
    expect(without.cause).toMatch(/needs a workflow scheduler/);
    expect(without.where).toBe("jobs");
    const withBoth = putIn(putIn(lean(level), "scheduler"), "objstore");
    expect(play(level, withBoth, wave, dag).passed).toBe(true);
    expect(level.slots.find((s) => s.id === "feed")!.options.find((o) => o.id === "dag")!.correct).toBeFalsy();
  });
});
