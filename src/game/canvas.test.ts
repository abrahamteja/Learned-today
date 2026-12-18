import { describe, expect, it } from "vitest";
import { storyLevels, storyTray } from "@/content/story";
import { parBuilds } from "@/content/worlds/par-builds";
import {
  COLS,
  ROWS,
  SLOT_HOST,
  USERS,
  USERS_CELL,
  canLink,
  carryOver,
  cleanCanvas,
  emptyCanvas,
  hostingBill,
  linkId,
  move,
  place,
  SALES_GROWTH,
  salesFor,
  toggleLink,
  unplace,
  wire,
  type Canvas,
} from "./canvas";
import { boardCost, runWave } from "./play";
import { storyKit } from "./story-kit";

const level1 = storyLevels[0];
const launch: Canvas = cleanCanvas(parBuilds[level1.id]);
const right = Object.fromEntries(level1.slots.map((s) => [s.id, s.options.find((o) => o.correct)!.id]));
const runs = (canvas: Canvas) => level1.waves.map((_, w) => runWave(level1, { bought: {}, choices: right, canvas }, w));
const without = (canvas: Canvas, link: string): Canvas => ({ ...canvas, links: canvas.links.filter((l) => l !== link) });

describe("the story canvas", () => {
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

  it("fails at once with nothing on it", () => {
    const run = runWave(level1, { bought: {}, choices: right, canvas: emptyCanvas() }, 0);
    expect(run.passed).toBe(false);
    expect(run.failedAt).toBe(0);
    expect(run.cause).toMatch(/DNS/);
  });

  it("holds launch day with the clean build", () => {
    expect(runs(launch).every((run) => run.passed)).toBe(true);
    expect(wire(storyKit, launch).loose).toEqual({});
  });

  it("fails when customers can't reach the server, or the server can't reach the database", () => {
    const cut = runWave(level1, { bought: {}, choices: right, canvas: without(launch, linkId(USERS, "server")) }, 0);
    expect(cut.passed).toBe(false);
    expect(cut.cause).toMatch(/no path from Users/);
    const noDb = runWave(level1, { bought: {}, choices: right, canvas: without(launch, linkId("server", "db")) }, 0);
    expect(noDb.cause).toMatch(/no database/);
  });

  it("has the reviewer fail a required part that's placed but not wired, and say how to wire it", () => {
    const canvas = without(launch, linkId("server", "logs"));
    const wiring = wire(storyKit, canvas);
    expect(wiring.loose.logs).toMatch(/App server isn't linked to it/);
    const run = runWave(level1, { bought: {}, choices: right, canvas }, 0);
    expect(run.passed).toBe(false);
    expect(run.cause).toBe("Reviewer: Logging is on the canvas, but App server isn't linked to it.");
  });

  it("wants HTTPS where customers connect, not just anywhere", () => {
    const behind = { ...launch, links: [...without(launch, linkId("tls", "server")).links] };
    expect(wire(storyKit, behind).loose.tls).toMatch(/nothing sends|isn't|doesn't send|has to sit/);
  });

  it("leaves an unwired part doing nothing", () => {
    const withCache = place(launch, "cache", 30);
    expect(wire(storyKit, withCache).loose.cache).toMatch(/Link App server → Cache/);
    expect(wire(storyKit, withCache).alive.cache).toBe(0);
    const linked = toggleLink(withCache, "server", "cache");
    expect(wire(storyKit, linked).alive.cache).toBe(1);
  });

  it("needs every server watched: a worker that doesn't log leaves logging unwired", () => {
    const level = storyLevels.find((l) => l.title === "Order emails")!;
    const counts = { ...level.start };
    for (const [id, n] of Object.entries(parBuilds[level.id])) counts[id] = (counts[id] ?? 0) + n;
    const canvas = without(cleanCanvas(counts), linkId("worker", "logs"));
    expect(wire(storyKit, canvas).loose.logs).toMatch(/Worker isn't linked/);
  });

  it("places, moves, counts and removes parts, keeping what you already owned", () => {
    let canvas = place(emptyCanvas(), "server", 5);
    expect(canvas.cells.server).toBe(5);
    canvas = place(canvas, "server");
    expect(canvas.counts.server).toBe(2);
    expect(place(place(canvas, "dns", 0), "dns").counts.dns).toBe(1);
    expect(move(canvas, "server", USERS_CELL).cells.server).toBe(5);
    expect(move(canvas, "server", COLS * ROWS).cells.server).toBe(5);
    expect(move(canvas, "server", 9).cells.server).toBe(9);
    canvas = toggleLink(place(canvas, "db", 20), "server", "db");
    expect(canvas.links).toEqual(["server>db"]);
    const owned = carryOver(canvas);
    expect(unplace(owned, "server").counts.server).toBe(1);
    expect(unplace(owned, "server").owned.server).toBe(1);
    expect(unplace(unplace(canvas, "db"), "db").links).toEqual([]);
    expect(toggleLink(canvas, "db", "server").links).toEqual(["server>db"]);
    expect(toggleLink(canvas, "server", "db").links).toEqual([]);
  });

  it("charges only for parts bought on this level", () => {
    const level = storyLevels[1];
    const canvas = place({ ...cleanCanvas(level.start), owned: { ...level.start } }, "server");
    expect(boardCost(level, { bought: {}, choices: {}, canvas }, 0)).toBe(storyKit.parts.server.cost);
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

  it("lays a clean build out with every part in its own square", () => {
    const all = Object.fromEntries(Object.keys(storyKit.parts).map((id) => [id, 1]));
    const canvas = cleanCanvas(all);
    const cells = Object.values(canvas.cells);
    expect(new Set(cells).size).toBe(cells.length);
    expect(cells).not.toContain(USERS_CELL);
    expect(Math.max(...cells)).toBeLessThan(COLS * ROWS);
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
