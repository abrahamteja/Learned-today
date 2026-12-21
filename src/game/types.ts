import type { Canvas } from "./canvas";
// The shared shape of every level, whatever world it's in. Each world has an engine that
// turns a board (parts plus design choices) into a run, one simulated second at a time.

export type TierState = "idle" | "ok" | "hot" | "over" | "missing";

export interface TierDef {
  id: string;
  label: string;
  /** "traffic" tiers sit on the request path and get flowing dots. "control" tiers sit beside it. */
  lane: "traffic" | "control";
}

export interface PartDef {
  id: string;
  name: string;
  tier: string;
  cost: number;
  icon: string;
  /** One line, shown in the parts tray. */
  blurb: string;
}

/** The parts and tiers a world builds with. */
export interface Kit {
  tiers: TierDef[];
  parts: Record<string, PartDef>;
}

/** One way to fill a design socket on the board, like "ID blocks" or "Canary release". */
export interface SlotOption<Mod = unknown, Effect = unknown> {
  id: string;
  /** Short, fits on a chip. */
  name: string;
  icon: string;
  cost: number;
  /** One line under the chip. */
  blurb: string;
  correct?: boolean;
  /** Why it holds or breaks, shown after a run with it. */
  why: string;
  mod?: Mod;
  effect?: Effect;
}

/** A socket on the board where the player plugs in a design decision. */
export interface Slot<Mod = unknown, Effect = unknown> {
  id: string;
  /** What the socket decides, a few words, like "ID generator". */
  label: string;
  tier: string;
  /** The decision as a question, like "How does a server make a new short code?" */
  question: string;
  /** The board runs with an empty socket. Otherwise it has to be filled first. */
  optional?: boolean;
  options: SlotOption<Mod, Effect>[];
}

export interface Wave<Event = unknown> {
  title: string;
  /** What happens this wave, one or two sentences. */
  brief: string;
  events: Event[];
  /** Sockets that open on the board this wave. */
  opens?: string[];
  /** Parts that join the tray this wave. */
  adds?: string[];
}

export interface QuizQuestion {
  prompt: string;
  /** An option's own why, when it has one, is shown when it's picked. */
  options: { text: string; correct?: boolean; why?: string }[];
  /** The working or the reason, a sentence or two. */
  why: string;
}

export interface Gauge {
  label: string;
  value: string;
  bad?: boolean;
}

/** One simulated second. */
export interface Frame {
  second: number;
  ok: boolean;
  state: Record<string, TierState>;
  /** Working copies of each part on the board right now. */
  alive: Record<string, number>;
  gauges: Gauge[];
  /** What each tier is doing this second, in a few words with numbers, by tier id. */
  meters?: Record<string, string>;
  /** How much room is left before the run fails, 0 to 1. */
  health: number;
  /** Share of traffic failing this second, 0 to 1. */
  failing: number;
  /** Customer requests answered this second, when the engine counts them. */
  served?: number;
  event?: string;
  /** What's going wrong, in a sentence, when something is. */
  cause?: string;
}

export interface Run {
  frames: Frame[];
  passed: boolean;
  failedAt?: number;
  cause?: string;
  /** Story mode: the part of the flow where it broke, a board row id. */
  where?: string;
}

/** What the player has put on the board: parts bought, and the option plugged into each socket. */
export interface Board {
  bought: Record<string, number>;
  choices: Record<string, string>;
  /** Story mode: where each part sits and how they're linked. Without it, everything bought counts as wired. */
  canvas?: Canvas;
}

export const RUN_SECONDS = 30;
