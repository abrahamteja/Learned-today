import type { DesignMod, SimEvent, WebSpec } from "@/sim/level";
import type { FlowEffect, FlowEvent, FlowMod, FlowSpec } from "./flow";
import type { StoryEvent, StoryMod, StorySpec } from "./story";
import type { QuizQuestion, Slot, Wave } from "./types";

interface LevelBase {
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
  /** The requirements, one short line each. */
  facts: string[];
  /** Money to spend on parts and design choices. */
  budget: number;
  /** What the leanest build that holds every wave costs. Checked by the tests. */
  par: number;
  /** Parts already on the board. They cost nothing and can't be removed. */
  start: Record<string, number>;
  /** Parts the tray offers from the first wave. */
  palette: string[];
  /** The questions that end the level: right answers pass it. */
  quiz: QuizQuestion[];
  /** The idea to remember, one sentence. */
  takeaway: string;
}

export interface WebLevel extends LevelBase {
  engine: "web";
  spec: WebSpec;
  slots: Slot<DesignMod>[];
  waves: Wave<SimEvent>[];
}

export interface FlowLevel extends LevelBase {
  engine: "flow";
  spec: FlowSpec;
  slots: Slot<FlowMod, FlowEffect>[];
  waves: Wave<FlowEvent>[];
}

export interface StoryLevel extends LevelBase {
  engine: "story";
  /** Which part of the story: 1 to 5. */
  chapter: number;
  /** Customers at this point in the story, a few words, like "2,000 customers". */
  users: string;
  spec: StorySpec;
  slots: Slot<StoryMod>[];
  waves: Wave<StoryEvent>[];
  /** Parts a reviewer requires on the board, checked before anything runs. */
  musts: string[];
}

export type GameLevel = WebLevel | FlowLevel | StoryLevel;
