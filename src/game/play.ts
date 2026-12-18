import { explainCause, simulate } from "@/sim/engine";
import { PARTS, PART_KINDS, TIERS, TIER_LABEL, emptyBuild, type Build } from "@/sim/parts";
import { runFlow } from "./flow";
import { flowKits } from "./kits";
import { canvasSpend, cleanCanvas, wire, wireBoard } from "./canvas";
import { runStory } from "./story";
import { storyKit } from "./story-kit";
import type { GameLevel } from "./level";
import type { Board, Frame, Kit, Run, SlotOption } from "./types";

const webKit: Kit = {
  tiers: TIERS.map((tier) => ({ id: tier, label: TIER_LABEL[tier], lane: "traffic" as const })),
  parts: Object.fromEntries(PART_KINDS.map((kind) => [kind, { ...PARTS[kind], id: kind }])),
};

export function kitFor(level: GameLevel): Kit {
  if (level.engine === "story") return storyKit;
  return level.engine === "web" ? webKit : flowKits[level.spec.kit];
}

/** Sockets open on the board by this wave. */
export function openSlots(level: GameLevel, wave: number): string[] {
  return level.waves.slice(0, wave + 1).flatMap((w) => w.opens ?? []);
}

/** Parts the tray offers by this wave. */
export function trayFor(level: GameLevel, wave: number): string[] {
  return [...level.palette, ...level.waves.slice(0, wave + 1).flatMap((w) => w.adds ?? [])];
}

export function chosenOption(level: GameLevel, board: Board, slotId: string): SlotOption | undefined {
  return level.slots.find((slot) => slot.id === slotId)?.options.find((option) => option.id === board.choices[slotId]);
}

/** Money spent: parts bought plus the design choices plugged in. Parts on the board at the start are free. */
export function boardCost(level: GameLevel, board: Board, wave: number): number {
  const kit = kitFor(level);
  if (level.engine === "story" && board.canvas) {
    const choices = openSlots(level, wave).reduce((sum, id) => sum + (chosenOption(level, board, id)?.cost ?? 0), 0);
    return canvasSpend(storyKit, board.canvas) + choices;
  }
  const parts = Object.entries(board.bought).reduce((sum, [id, count]) => sum + (kit.parts[id]?.cost ?? 0) * count, 0);
  const choices = openSlots(level, wave).reduce((sum, id) => sum + (chosenOption(level, board, id)?.cost ?? 0), 0);
  return parts + choices;
}

/** Sockets that must be filled before this wave can run. */
export function emptySockets(level: GameLevel, board: Board, wave: number): string[] {
  return openSlots(level, wave).filter((id) => {
    const slot = level.slots.find((s) => s.id === id);
    return slot && !slot.optional && !board.choices[id];
  });
}

const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;

/** Run the board through one wave of the level. Pure. */
export function runWave(level: GameLevel, board: Board, wave: number): Run {
  const open = openSlots(level, wave);
  if (level.engine === "story") {
    // On the board, a part works only where you put it in the flow. Without a board, the parts count
    // as the start plus what was bought, each in its usual place.
    const counts: Record<string, number> = { ...level.start };
    for (const [id, n] of Object.entries(board.bought)) counts[id] = (counts[id] ?? 0) + n;
    const wiring = board.canvas ? wireBoard(storyKit, board.canvas) : wire(storyKit, cleanCanvas(counts), true);
    return runStory(storyKit, level, board, open, level.waves[wave].events, wiring);
  }
  if (level.engine === "flow") {
    return runFlow(flowKits[level.spec.kit], level, board, open, level.waves[wave].events);
  }
  const built: Build = emptyBuild();
  for (const kind of PART_KINDS) built[kind] = (level.start[kind] ?? 0) + (board.bought[kind] ?? 0);
  const mod = {};
  for (const id of open) {
    const option = level.slots.find((slot) => slot.id === id)?.options.find((o) => o.id === board.choices[id]);
    Object.assign(mod, option?.mod ?? {});
  }
  const result = simulate(level.spec, built, { mod, events: level.waves[wave].events });
  let failing = 0;
  const frames: Frame[] = result.ticks.map((tick) => {
    if (!tick.ok) failing++;
    return {
      second: tick.second,
      ok: tick.ok,
      state: tick.state,
      alive: { ...tick.alive },
      gauges: [
        { label: "p95", value: `${tick.p95} ms`, bad: tick.p95 > level.spec.p95Ms },
        { label: "Errors", value: pct(tick.errorRate), bad: tick.errorRate > 0.01 },
      ],
      // A run may miss one second in thirty, so two misses empty the bar.
      meters: tick.meters,
      health: Math.max(0, 1 - failing / 2),
      failing: tick.errorRate,
      event: tick.event,
      cause: tick.cause ? explainCause(tick.cause) : undefined,
    };
  });
  return {
    frames,
    passed: result.passed,
    failedAt: result.passed ? undefined : result.failedAt,
    cause: result.passed || !result.cause ? undefined : explainCause(result.cause),
  };
}

/** Senior mode leaves only a tenth over the leanest build. */
export const SENIOR_SLACK = 1.1;

/** Money to spend on this level, in normal or Senior mode. */
export function budgetFor(level: GameLevel, senior = false): number {
  return senior ? Math.ceil((level.par * SENIOR_SLACK) / 10) * 10 : level.budget;
}

/** The goals a level shows before you build, a few words each. */
export function goalsOf(level: GameLevel, senior = false): string[] {
  const money = `$${budgetFor(level, senior)} to spend`;
  if (level.engine === "web") return [`p95 under ${level.spec.p95Ms} ms`, "Hold 29 of 30 seconds", money];
  if (level.engine === "story") {
    const goals = [`${level.spec.sloPct}% of requests succeed`, "No breaches", "Pass the reviewer"];
    if (level.spec.maxLagS !== undefined) goals.push(`Jobs at most ${level.spec.maxLagS} s late`);
    return [...goals, money];
  }
  const what = {
    devops: "of requests succeed",
    data: "of events arrive",
    ml: "of answers right",
    ai: "of answers right",
    sec: "of requests succeed",
  }[level.spec.kit];
  const goals = [`${level.spec.sloPct}% ${what}`];
  if (level.spec.kit === "sec") goals.push("No breaches");
  if (level.spec.maxLagS !== undefined) goals.push(`At most ${level.spec.maxLagS} s behind`);
  return [...goals, money];
}

export interface LevelMarks {
  /** Runs it took to clear each wave. */
  waveTries: number[];
  /** Right answers on the first try of the quiz. */
  quizRight: number;
  quizTotal: number;
  /** What the board cost when the last wave held, and what the leanest known build costs. */
  spent: number;
  par: number;
}

export interface ScoreLine {
  label: string;
  points: number;
  max: number;
  /** A few words on how the points were earned. */
  note?: string;
}

export interface LevelScore {
  total: number;
  stars: number;
  /** 30 when the level was cleared, kept so saved progress can tell a pass from a fail. */
  resolved: number;
  lines: ScoreLine[];
}

/** Share of quiz answers needed to clear the level. */
export const QUIZ_PASS = 2 / 3;

/** Points for spending close to the leanest build: wasted parts cost stars. */
export function leanPoints(spent: number, par: number): number {
  if (spent <= par) return 20;
  if (spent <= par * 1.15) return 14;
  if (spent <= par * 1.3) return 8;
  return 0;
}

/** Score a cleared level out of 100: holding the waves counts most, then a lean build, then the quiz. */
export function scoreLevel(marks: LevelMarks): LevelScore {
  const waveMax = 50 / Math.max(marks.waveTries.length, 1);
  const waves = marks.waveTries.reduce((sum, tries) => sum + waveMax * (tries <= 1 ? 1 : tries === 2 ? 0.7 : 0.5), 0);
  const lines: ScoreLine[] = [
    { label: "Waves held", points: Math.round(waves), max: 50 },
    {
      label: "Lean build",
      points: leanPoints(marks.spent, marks.par),
      max: 20,
      note: marks.spent <= marks.par ? `$${marks.spent}, as lean as it gets` : `$${marks.spent}; the leanest build is $${marks.par}`,
    },
    { label: "Quiz", points: Math.round((30 * marks.quizRight) / Math.max(marks.quizTotal, 1)), max: 30 },
  ];
  const total = lines.reduce((sum, line) => sum + line.points, 0);
  const stars = total >= 90 ? 3 : total >= 70 ? 2 : 1;
  return { total, stars, resolved: 30, lines };
}
