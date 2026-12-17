import type { Build, PartKind } from "./parts";

export type SimEvent =
  /** Traffic multiplies by factor. With target "abuse", only the abusive share does. */
  | { at: number; kind: "spike"; factor: number; until?: number; target?: "all" | "abuse"; label: string }
  | { at: number; kind: "kill"; part: Extract<PartKind, "server" | "replica" | "cache">; label: string }
  /** Extra writes a second on top of normal traffic, such as an import or a fan-out. */
  | { at: number; kind: "burst"; writes: number; until?: number; label: string };

/** How a design decision changes the system. Everything is optional; {} changes nothing. */
export interface DesignMod {
  /** Database writes for every write request, such as a lookup and a retry. Default 1. */
  writeCost?: number;
  /** The most writes a second the design allows, such as one locked row. */
  writeCap?: number;
  /** Replaces the level's cache hit rate. */
  cacheHitRate?: number;
  /** Share of abusive traffic that gets past the rate limiter. Default 0. */
  abuseLeak?: number;
  /** Database writes for every request that reaches the rate limiter, such as a counter row. */
  limiterDbWrites?: number;
  /** Multiplies burst writes, such as pushing one post into every follower's feed. Default 1. */
  burstFactor?: number;
  /** Share of database reads that must go to the primary. Default 0. */
  primaryReadShare?: number;
  /** A correctness bug that fails the run from the first surprise on, in one sentence. */
  flaw?: string;
}

export interface QuestionOption {
  text: string;
  correct?: boolean;
  /** Why it's right or wrong, in a sentence. */
  why: string;
}

export interface ClarifyQuestion {
  /** What the player asks the interviewer. */
  text: string;
  /** The interviewer's reply. */
  answer: string;
  useful: boolean;
  /** Why it's worth asking, or not. */
  why: string;
}

export interface EstimateQuestion {
  prompt: string;
  options: { text: string; correct?: boolean }[];
  /** The working, step by step, in a sentence or two. */
  math: string;
}

export interface DeepDiveOption {
  text: string;
  correct?: boolean;
  why: string;
  mod: DesignMod;
}

export interface BuildLevel {
  /** URL id, like "1-1". */
  id: string;
  world: number;
  number: number;
  title: string;
  /** What the interviewer says to open, like "Design a link shortener." */
  prompt: string;
  /** The scenario in one line. */
  brief: string;
  /** What the level teaches, a few words. */
  teaches: string;
  boss?: boolean;
  /** Stage 1: pick the questions worth asking. */
  clarify: { pick: number; questions: ClarifyQuestion[] };
  /** The requirements once clarified, one short line each. */
  facts: string[];
  /** Stage 2: back-of-the-envelope numbers. */
  estimates: EstimateQuestion[];
  /** Stage 3: the build, run against this traffic. */
  traffic: {
    rps: number;
    /** Share of requests for images and scripts, which a CDN can serve. */
    staticShare: number;
    /** Share of the other requests that only read. The rest write. */
    readShare: number;
    /** Share of reads a cache can answer. */
    cacheHitRate: number;
    /** Network time from users to your servers, each way combined. */
    distanceMs: number;
    /** Share of all traffic that is abusive and a rate limiter should turn away. */
    abuseShare?: number;
  };
  goal: { p95Ms: number; budget: number };
  /** Parts already on the board. They cost nothing and can't be removed. */
  start: Partial<Build>;
  /** Parts the tray offers. */
  palette: PartKind[];
  /** Surprises during the design run. Often none: the deep dive brings the twist. */
  events: SimEvent[];
  /** Stage 4: a twist and a design decision that changes how the system behaves. */
  deepDive: { twist: string; question: string; events: SimEvent[]; options: DeepDiveOption[] };
  /** Stage 5: the interviewer's follow-up. */
  question: { prompt: string; options: QuestionOption[] };
  /** The idea to remember, one sentence. */
  takeaway: string;
}
