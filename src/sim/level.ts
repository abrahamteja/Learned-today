import type { Build, PartKind } from "./parts";

export type SimEvent =
  | { at: number; kind: "spike"; factor: number; until?: number; label: string }
  | { at: number; kind: "kill"; part: Extract<PartKind, "server" | "replica" | "cache">; label: string };

export interface QuestionOption {
  text: string;
  correct?: boolean;
  /** Why it's right or wrong, in a sentence. */
  why: string;
}

export interface BuildLevel {
  /** URL id, like "1-1". */
  id: string;
  world: number;
  number: number;
  title: string;
  /** The scenario in one line. */
  brief: string;
  /** What the level teaches, a few words. */
  teaches: string;
  boss?: boolean;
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
  };
  goal: { p95Ms: number; budget: number };
  /** Parts already on the board. They cost nothing and can't be removed. */
  start: Partial<Build>;
  /** Parts the tray offers. */
  palette: PartKind[];
  events: SimEvent[];
  question: { prompt: string; options: QuestionOption[] };
  /** The idea to remember, one sentence. */
  takeaway: string;
}
