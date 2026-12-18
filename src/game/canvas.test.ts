import { describe, expect, it } from "vitest";
import { storyLevels, storyTray } from "@/content/story";
import { parBuilds } from "@/content/worlds/par-builds";
import {
  COLS,
  ROWS,
  SALES_GROWTH,
  SLOT_HOST,
  USERS,
  USERS_CELL,
  boardOf,
  canLink,
  carryOver,
  cleanCanvas,
  emptyCanvas,
  hostingBill,
  linkId,
  misplaced,
  moveTo,
  partsIn,
  putIn,
  salesFor,
  unplace,
  wire,
  wireBoard,
  worksIn,
  type Canvas,
} from "./canvas";
import { boardCost, runWave } from "./play";
import { storyKit } from "./story-kit";

const level1 = storyLevels[0];
const launch: Canvas = boardOf(parBuilds[level1.id]);
const right = Object.fromEntries(level1.slots.map((s) => [s.id, s.options.find((o) => o.correct)!.id]));
const run = (canvas: Canvas, wave = 0) => runWave(level1, { bought: {}, choices: right, canvas }, wave);
const without = (canvas: Canvas, id: string): Canvas => unplace(canvas, id);

describe("the story board", () => {
  it("fails at once with nothing on it", () => {
    const empty = run(emptyCanvas());
    expect(empty.passed).toBe(false);
    expect(empty.failedAt).toBe(0);
    expect(empty.cause).toMatch(/you need DNS at the edge/);
  });

  it("holds launch day with every part where it belongs", () => {
    expect(level1.waves.every((_, w) => run(launch, w).passed)).toBe(true);
    expect(wireBoard(storyKit, launch).loose).toEqual({});
  });

  it("fails when there's no app server, or no database", () => {
    expect(run(without(launch, "server")).cause).toMatch(/No app server is taking requests/);
    expect(run(without(launch, "db")).cause).toMatch(/no database/);
  });

  it("lets you put a part anywhere, but it only works where it belongs in the flow", () => {
    const wrong = moveTo(launch, "logs", "cache");
    expect(misplaced(wrong).logs).toBe("it does nothing in Cache. It belongs in Operations or Services.");
    expect(wireBoard(storyKit, wrong).alive.logs).toBe(0);
    const failed = run(wrong);
    expect(failed.passed).toBe(false);
    expect(failed.cause).toBe("Reviewer: Logging is on the board, but it does nothing in Cache. It belongs in Operations or Services.");
    // Logging also works next to the services it watches.
    expect(run(moveTo(launch, "logs", "app")).passed).toBe(true);
  });

  it("puts security in the flow where customers come in", () => {
    expect(worksIn("waf")).toEqual(["edge", "entry"]);
    expect(worksIn("tls")).toEqual(["edge", "entry"]);
    expect(run(moveTo(launch, "tls", "entry")).passed).toBe(true);
    expect(misplaced(moveTo(launch, "tls", "db")).tls).toMatch(/belongs in Edge or Front door/);
  });

  it("leaves a part doing nothing until what it depends on is there", () => {
    const cacheOnly = putIn(emptyCanvas(), "cache", "cache");
    expect(wireBoard(storyKit, cacheOnly).loose.cache).toBe("it needs App server to work.");
    const withServer = putIn(cacheOnly, "server", "app");
    expect(wireBoard(storyKit, withServer).alive.cache).toBe(1);
  });

  it("puts, adds, moves and takes off parts, keeping what you already owned", () => {
    let canvas = putIn(emptyCanvas(), "server", "edge");
    expect(canvas.rows?.server).toBe("edge");
    canvas = putIn(canvas, "server", "db");
    expect(canvas.counts.server).toBe(2);
    expect(canvas.rows?.server).toBe("edge");
    expect(putIn(putIn(canvas, "dns", "edge"), "dns").counts.dns).toBe(1);
    canvas = moveTo(canvas, "server", "app");
    expect(partsIn(storyKit, canvas, "app")).toEqual(["server"]);
    expect(moveTo(canvas, "db", "app")).toBe(canvas);
    const owned = carryOver(canvas);
    expect(unplace(owned, "server").counts.server).toBe(1);
    expect(unplace(owned, "server").owned.server).toBe(1);
    const gone = unplace(unplace(canvas, "server"), "server");
    expect(gone.counts.server).toBeUndefined();
    expect(gone.rows?.server).toBeUndefined();
  });

  it("charges only for parts bought on this level", () => {
    const level = storyLevels[1];
    const canvas = putIn(carryOver(boardOf(level.start)), "server");
    expect(boardCost(level, { bought: {}, choices: {}, canvas }, 0)).toBe(storyKit.parts.server.cost);
  });

  it("doesn't count rebuilding the last level's system against you when you start without it", () => {
    const level = storyLevels[1];
    const rebuilt = { ...boardOf(level.start), credit: hostingBill(storyKit, level.start) };
    expect(boardCost(level, { bought: {}, choices: {}, canvas: rebuilt }, 0)).toBe(0);
    expect(boardCost(level, { bought: {}, choices: {}, canvas: putIn(rebuilt, "server") }, 0)).toBe(storyKit.parts.server.cost);
  });

  it("grows sales with the system: each level's sales pay the bill for the build so far, plus its budget", () => {
    const sales = storyLevels.map((_, i) => salesFor(storyKit, storyLevels, i));
    for (let i = 1; i < sales.length; i++) expect(sales[i] - sales[i - 1], storyLevels[i].id).toBeGreaterThanOrEqual(SALES_GROWTH);
    for (const [i, level] of storyLevels.entries()) expect(sales[i] - hostingBill(storyKit, level.start)).toBeGreaterThanOrEqual(level.budget);
  });

  it("puts every design decision on a part that exists", () => {
    for (const level of storyLevels)
      for (const slot of level.slots) expect(storyKit.parts[SLOT_HOST[slot.id]], `${level.id} ${slot.id}`).toBeDefined();
  });

  it("knows where every part works", () => {
    for (const id of Object.keys(storyKit.parts)) expect(worksIn(id).length, id).toBeGreaterThan(0);
  });

  it("offers every part met so far, and marks the new ones", () => {
    const first = storyTray(1);
    expect(first.fresh).toEqual(first.parts);
    const second = storyTray(2);
    expect(second.parts).toEqual(expect.arrayContaining(first.parts));
    expect(second.fresh).toContain("lb");
    expect(second.fresh).not.toContain("server");
  });
});

// Under the board, parts are wired the way a senior engineer would wire them. These check those wiring rules.
describe("the wiring underneath", () => {
  const clean = cleanCanvas(parBuilds[level1.id]);
  const cut = (canvas: Canvas, link: string): Canvas => ({ ...canvas, links: canvas.links.filter((l) => l !== link) });

  it("wires a request the way it travels: customers find you, reach a server, and the server saves to a database", () => {
    expect(canLink(USERS, "dns")).toBe(true);
    expect(canLink(USERS, "server")).toBe(true);
    expect(canLink("server", "db")).toBe(true);
    expect(canLink("server", "logs")).toBe(true);
    expect(canLink("logs", "server")).toBe(false);
    expect(canLink("db", "backups")).toBe(true);
    expect(canLink("backups", "db")).toBe(false);
    expect(canLink("dns", "dns")).toBe(false);
  });

  it("finds nothing loose in a clean build", () => {
    expect(wire(storyKit, clean).loose).toEqual({});
  });

  it("finds a part that's missing a connection", () => {
    expect(wire(storyKit, cut(clean, linkId("server", "logs"))).loose.logs).toMatch(/App server isn't linked to it/);
    expect(wire(storyKit, cut(clean, linkId(USERS, "server"))).broken).toMatch(/no path from Users/);
  });

  it("needs every server watched: a worker that doesn't log leaves logging unwired", () => {
    const level = storyLevels.find((l) => l.title === "Order emails")!;
    const counts = { ...level.start };
    for (const [id, n] of Object.entries(parBuilds[level.id])) counts[id] = (counts[id] ?? 0) + n;
    expect(wire(storyKit, cut(cleanCanvas(counts), linkId("worker", "logs"))).loose.logs).toMatch(/Worker isn't linked/);
  });

  it("lays a clean build out with every part in its own square", () => {
    const all = Object.fromEntries(Object.keys(storyKit.parts).map((id) => [id, 1]));
    const cells = Object.values(cleanCanvas(all).cells);
    expect(new Set(cells).size).toBe(cells.length);
    expect(cells).not.toContain(USERS_CELL);
    expect(Math.max(...cells)).toBeLessThan(COLS * ROWS);
  });
});
