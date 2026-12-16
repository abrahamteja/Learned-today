import type { Effect, Level } from "./level";

export type IncidentStatus = "active" | "resolved" | "down";

export interface IncidentEvent {
  minute: number;
  kind: "alert" | "clue" | "action" | "resolved" | "down";
  text: string;
}

/** Everything about one run of a level. Plain data, so it can be saved and restored. */
export interface IncidentState {
  levelId: string;
  minutes: number;
  health: number;
  status: IncidentStatus;
  cluesRead: string[];
  actionsTaken: string[];
  events: IncidentEvent[];
  /** The diagnosis option the player chose once the incident was over. */
  diagnosis: string | null;
  /** The prevention options the player chose once the incident was over. */
  prevention: string[] | null;
}

export function startIncident(level: Level): IncidentState {
  return {
    levelId: level.id,
    minutes: 0,
    health: level.startingHealth,
    status: "active",
    cluesRead: [],
    actionsTaken: [],
    events: [{ minute: 0, kind: "alert", text: level.alert.title }],
    diagnosis: null,
    prevention: null,
  };
}

function checkLevel(level: Level, state: IncidentState) {
  if (state.levelId !== level.id) {
    throw new Error(`This run is for "${state.levelId}", not "${level.id}"`);
  }
}

/** Let time pass while the incident is open, and take the system down if health runs out. */
function passTime(level: Level, state: IncidentState, minutes: number): IncidentState {
  const health = clamp(Math.round(state.health - level.healthLossPerMinute * minutes));
  return { ...state, minutes: state.minutes + minutes, health };
}

function settle(state: IncidentState): IncidentState {
  if (state.status === "active" && state.health <= 0) {
    return {
      ...state,
      status: "down",
      events: [...state.events, { minute: state.minutes, kind: "down", text: "The system went down." }],
    };
  }
  return state;
}

export function readClue(level: Level, state: IncidentState, clueId: string): IncidentState {
  checkLevel(level, state);
  const clue = level.clues.find((c) => c.id === clueId);
  if (!clue) throw new Error(`Unknown clue "${clueId}" in level "${level.id}"`);
  // Reading again is free, and nothing changes once the incident is over.
  if (state.status !== "active" || state.cluesRead.includes(clueId)) return state;

  const later = passTime(level, state, clue.minutes);
  return settle({
    ...later,
    cluesRead: [...state.cluesRead, clueId],
    events: [...state.events, { minute: later.minutes, kind: "clue", text: clue.title }],
  });
}

/**
 * What an action did in this run. An action taken before the ones it needs has its `otherwise` effect.
 * Works for actions already taken (judged by what came before them) and for ones not taken yet.
 */
export function actionEffect(level: Level, state: IncidentState, actionId: string): Effect {
  const action = level.actions.find((a) => a.id === actionId);
  if (!action) throw new Error(`Unknown action "${actionId}" in level "${level.id}"`);
  const position = state.actionsTaken.indexOf(actionId);
  const before = position === -1 ? state.actionsTaken : state.actionsTaken.slice(0, position);
  const early = action.otherwise && action.needs.some((id) => !before.includes(id));
  return early ? action.otherwise! : action;
}

export function takeAction(level: Level, state: IncidentState, actionId: string): IncidentState {
  checkLevel(level, state);
  const action = level.actions.find((a) => a.id === actionId);
  if (!action) throw new Error(`Unknown action "${actionId}" in level "${level.id}"`);
  if (state.status !== "active" || state.actionsTaken.includes(actionId)) return state;

  const effect = actionEffect(level, state, actionId);
  const actionsTaken = [...state.actionsTaken, actionId];
  const later = passTime(level, state, action.minutes);
  // If the system ran out of health while the action was underway, it went down first.
  if (later.health <= 0) {
    return settle({ ...later, actionsTaken });
  }
  const health = clamp(later.health + effect.health);
  const events: IncidentEvent[] = [
    ...state.events,
    { minute: later.minutes, kind: "action", text: `${action.label}: ${effect.feedback}` },
  ];
  const next: IncidentState = { ...later, health, actionsTaken, events };
  const setDone = level.resolvedWhen.some((set) => set.every((id) => actionsTaken.includes(id)));

  if ((effect.outcome === "fixes" || setDone) && health > 0) {
    return {
      ...next,
      status: "resolved",
      events: [...events, { minute: later.minutes, kind: "resolved", text: "Incident resolved." }],
    };
  }
  return settle(next);
}

/** Once the incident is over, say what caused it. One answer, and it can't be changed. */
export function answerDiagnosis(level: Level, state: IncidentState, optionId: string): IncidentState {
  checkLevel(level, state);
  if (!level.diagnosis.options.some((o) => o.id === optionId)) {
    throw new Error(`Unknown diagnosis "${optionId}" in level "${level.id}"`);
  }
  if (state.status === "active" || state.diagnosis !== null) return state;
  return { ...state, diagnosis: optionId };
}

/** Then pick what would stop it happening again: exactly `pick` answers, once. */
export function answerPrevention(level: Level, state: IncidentState, optionIds: string[]): IncidentState {
  checkLevel(level, state);
  const { pick, options } = level.prevention;
  const unknown = optionIds.find((id) => !options.some((o) => o.id === id));
  if (unknown) throw new Error(`Unknown prevention "${unknown}" in level "${level.id}"`);
  if (new Set(optionIds).size !== pick || optionIds.length !== pick) {
    throw new Error(`Pick exactly ${pick} different answers`);
  }
  if (state.status === "active" || state.diagnosis === null || state.prevention !== null) return state;
  return { ...state, prevention: [...optionIds] };
}

/** The run is finished once the incident is over and both debrief questions are answered. */
export function isDebriefDone(state: IncidentState): boolean {
  return state.status !== "active" && state.diagnosis !== null && state.prevention !== null;
}

export interface Score {
  total: number;
  /** 30 points for fixing it at all. */
  resolved: number;
  /** Up to 20 points for finishing at or under par. */
  speed: number;
  /** Up to 10 points, minus 5 for each action that did nothing or made it worse. */
  precision: number;
  /** 25 points for naming the root cause. */
  diagnosis: number;
  /** Up to 15 points for choosing what stops it happening again. */
  prevention: number;
  stars: 0 | 1 | 2 | 3;
}

export function scoreIncident(level: Level, state: IncidentState): Score {
  checkLevel(level, state);
  const diagnosis = level.diagnosis.options.find((o) => o.id === state.diagnosis)?.correct ? 25 : 0;
  const rightPicks = (state.prevention ?? []).filter((id) => level.prevention.options.find((o) => o.id === id)?.correct).length;
  const prevention = Math.round((15 * rightPicks) / level.prevention.pick);

  if (state.status !== "resolved") {
    // Nothing for the response, but what you understood afterwards still counts. No stars.
    return { total: diagnosis + prevention, resolved: 0, speed: 0, precision: 0, diagnosis, prevention, stars: 0 };
  }

  const overPar = Math.max(0, state.minutes - level.parMinutes);
  // Lose all speed points at twice the par time.
  const speed = Math.round(20 * Math.max(0, 1 - overPar / level.parMinutes));

  const misses = state.actionsTaken.filter((id) => {
    const { outcome } = actionEffect(level, state, id);
    return outcome === "nothing" || outcome === "harms";
  }).length;
  const precision = Math.max(0, 10 - 5 * misses);

  const total = 30 + speed + precision + diagnosis + prevention;
  const stars = total >= 90 ? 3 : total >= 70 ? 2 : 1;
  return { total, resolved: 30, speed, precision, diagnosis, prevention, stars };
}

function clamp(health: number) {
  return Math.min(100, Math.max(0, health));
}
