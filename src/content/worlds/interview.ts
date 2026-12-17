import type { WebLevel } from "@/game/level";
import type { DesignMod, SimEvent } from "@/sim/level";
import type { PartKind, Tier } from "@/sim/parts";

/** A World 1 level as written: an interview problem with one twist and one design decision. */
export interface InterviewDef {
  id: string;
  world: number;
  number: number;
  title: string;
  prompt: string;
  brief: string;
  teaches: string;
  boss?: boolean;
  facts: string[];
  /** Back-of-the-envelope questions, asked in the quiz. */
  estimates: { prompt: string; options: { text: string; correct?: boolean }[]; math: string }[];
  traffic: Omit<WebLevel["spec"], "p95Ms">;
  goal: { p95Ms: number; budget: number };
  start: Partial<Record<PartKind, number>>;
  palette: PartKind[];
  /** Surprises during the launch wave. */
  events: SimEvent[];
  deepDive: {
    twist: string;
    question: string;
    /** The socket's name on the board. */
    label: string;
    tier: Tier;
    events: SimEvent[];
    options: { text: string; short: string; icon: string; correct?: boolean; why: string; mod: DesignMod }[];
  };
  /** The interviewer's follow-up, asked last in the quiz. */
  question: { prompt: string; options: { text: string; correct?: boolean; why: string }[] };
  takeaway: string;
}

const n = (value: number) => Math.round(value).toLocaleString("en-US");
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Turn an interview problem into two waves on the board and a closing quiz. */
export function interview(def: InterviewDef): WebLevel {
  const follow = def.question;
  return {
    engine: "web",
    id: def.id,
    world: def.world,
    number: def.number,
    title: def.title,
    prompt: def.prompt,
    brief: def.brief,
    teaches: def.teaches,
    boss: def.boss,
    facts: def.facts,
    budget: def.goal.budget,
    start: def.start,
    palette: def.palette,
    spec: { ...def.traffic, p95Ms: def.goal.p95Ms },
    slots: [
      {
        id: "design",
        label: def.deepDive.label,
        tier: def.deepDive.tier,
        question: def.deepDive.question,
        options: def.deepDive.options.map((option) => ({
          id: slug(option.short),
          name: option.short,
          icon: option.icon,
          cost: 0,
          blurb: option.text,
          correct: option.correct,
          why: option.why,
          mod: option.mod,
        })),
      },
    ],
    waves: [
      {
        title: "Launch day",
        brief: `${n(def.traffic.rps)} requests a second arrive. Build enough to hold them on budget.`,
        events: def.events,
      },
      { title: "The twist", brief: def.deepDive.twist, events: def.deepDive.events, opens: ["design"] },
    ],
    quiz: [
      ...def.estimates.map((estimate) => ({ prompt: estimate.prompt, options: estimate.options, why: estimate.math })),
      { prompt: follow.prompt, options: follow.options, why: follow.options.find((option) => option.correct)?.why ?? "" },
    ],
    takeaway: def.takeaway,
  };
}
