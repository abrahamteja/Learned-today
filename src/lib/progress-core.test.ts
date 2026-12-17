import { describe, expect, it } from "vitest";
import {
  EMPTY_PROGRESS,
  MAX_RUNS,
  dayKey,
  exportCode,
  importCode,
  mergeProgress,
  parseProgress,
  recordRun,
  streak,
  totals,
  type Run,
} from "./progress-core";

function run(levelId: string, at: Date, total = 80, stars = 2): Run {
  return { levelId, at: at.toISOString(), total, stars, resolved: true };
}

const day = (d: number, hour = 12) => new Date(2026, 11, d, hour);

describe("parseProgress", () => {
  it("treats nothing or junk as empty", () => {
    expect(parseProgress(null)).toEqual(EMPTY_PROGRESS);
    expect(parseProgress("not json")).toEqual(EMPTY_PROGRESS);
    expect(parseProgress('{"version":2,"best":{"a":{"best":500,"stars":9}},"runs":[]}')).toEqual(EMPTY_PROGRESS);
  });

  it("upgrades the first version's best scores without losing them", () => {
    const legacy = JSON.stringify({ "infra-disk-full": { best: 90, stars: 3 } });
    expect(parseProgress(legacy)).toEqual({ version: 2, best: { "infra-disk-full": { best: 90, stars: 3 } }, runs: [] });
  });

  it("reads what it writes", () => {
    const data = recordRun(EMPTY_PROGRESS, run("a", day(1)));
    expect(parseProgress(JSON.stringify(data))).toEqual(data);
  });
});

describe("recordRun", () => {
  it("adds runs newest first and keeps the best score", () => {
    let data = recordRun(EMPTY_PROGRESS, run("a", day(1), 90, 3));
    data = recordRun(data, run("a", day(2), 60, 1));
    expect(data.best.a).toEqual({ best: 90, stars: 3 });
    expect(data.runs.map((r) => r.total)).toEqual([60, 90]);
    data = recordRun(data, run("a", day(3), 95, 3));
    expect(data.best.a).toEqual({ best: 95, stars: 3 });
  });

  it("caps the history", () => {
    let data = EMPTY_PROGRESS;
    for (let i = 0; i < MAX_RUNS + 5; i++) data = recordRun(data, run("a", new Date(2026, 0, 1, 0, i)));
    expect(data.runs).toHaveLength(MAX_RUNS);
  });
});

describe("streak", () => {
  it("counts days in a row up to today", () => {
    const runs = [run("a", day(14)), run("b", day(15, 8)), run("c", day(15, 22)), run("a", day(16)), run("a", day(17))];
    expect(streak(runs, day(17, 20))).toEqual({ current: 4, longest: 4, playedToday: true });
  });

  it("keeps yesterday's streak alive until today ends", () => {
    const runs = [run("a", day(15)), run("a", day(16))];
    expect(streak(runs, day(17, 9))).toEqual({ current: 2, longest: 2, playedToday: false });
  });

  it("breaks after a missed day but remembers the longest", () => {
    const runs = [run("a", day(10)), run("a", day(11)), run("a", day(12)), run("a", day(15))];
    expect(streak(runs, day(17))).toEqual({ current: 0, longest: 3, playedToday: false });
  });

  it("crosses a month end", () => {
    const runs = [run("a", new Date(2026, 10, 30, 12)), run("a", new Date(2026, 11, 1, 12))];
    expect(streak(runs, new Date(2026, 11, 1, 18)).current).toBe(2);
  });

  it("uses the player's local day", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("totals", () => {
  it("counts only playable levels", () => {
    const data = recordRun(recordRun(EMPTY_PROGRESS, run("a", day(1), 95, 3)), run("retired", day(2), 90, 3));
    expect(totals(data, ["a", "b"])).toEqual({ finished: 1, stars: 3, maxStars: 6 });
  });
});

describe("mergeProgress", () => {
  it("keeps the better score per level and each run once", () => {
    const phone = recordRun(recordRun(EMPTY_PROGRESS, run("a", day(1), 70, 1)), run("b", day(3), 95, 3));
    const laptop = recordRun(recordRun(EMPTY_PROGRESS, run("a", day(2), 90, 3)), run("b", day(3), 95, 3));
    const merged = mergeProgress(phone, laptop);
    expect(merged.best).toEqual({ a: { best: 90, stars: 3 }, b: { best: 95, stars: 3 } });
    expect(merged.runs.map((r) => r.at)).toEqual([day(3).toISOString(), day(2).toISOString(), day(1).toISOString()]);
  });
});

describe("backup codes", () => {
  it("round-trip", () => {
    const data = recordRun(EMPTY_PROGRESS, run("infra-disk-full", day(1), 100, 3));
    expect(importCode(exportCode(data))).toEqual(data);
    expect(importCode(`  ${exportCode(data)}\n`)).toEqual(data);
  });

  it("reject anything else", () => {
    expect(importCode("hello")).toBeNull();
    expect(importCode("LT2:not-base64!!")).toBeNull();
    expect(importCode("LT2:" + btoa('{"version":2,"best":{},"runs":"x"}'))).toBeNull();
  });
});
