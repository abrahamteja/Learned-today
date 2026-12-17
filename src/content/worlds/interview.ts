import type { WebLevel } from "@/game/level";
import type { Slot } from "@/game/types";
import type { DesignMod, SimEvent } from "@/sim/level";
import type { PartKind, Tier } from "@/sim/parts";

/** One answer to a design question, as written. */
export interface ChoiceDef {
  text: string;
  short: string;
  icon: string;
  cost?: number;
  correct?: boolean;
  why: string;
  mod: DesignMod;
}

/** A design question that opens as a socket on the board. */
export interface SocketDef {
  id: string;
  /** The socket's name on the board. */
  label: string;
  tier: Tier;
  question: string;
  options: ChoiceDef[];
}

/** A World 1 level as written: an interview problem with a launch, a twist and sometimes a finale. */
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
  /** par is what the leanest build that holds every wave costs. */
  goal: { p95Ms: number; budget: number; par: number };
  start: Partial<Record<PartKind, number>>;
  palette: PartKind[];
  /** Surprises during the launch wave, and the sockets that open with it. */
  events: SimEvent[];
  launch?: SocketDef;
  deepDive: {
    twist: string;
    question: string;
    label: string;
    tier: Tier;
    events: SimEvent[];
    options: ChoiceDef[];
  };
  /** A third wave that stacks one more failure on top of the twist. */
  finale?: { title: string; brief: string; events: SimEvent[]; socket?: SocketDef; adds?: PartKind[] };
  /** The interviewer's follow-up, asked last in the quiz. */
  question: { prompt: string; options: { text: string; correct?: boolean; why: string }[] };
  takeaway: string;
}

const n = (value: number) => Math.round(value).toLocaleString("en-US");
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function slotOf(socket: SocketDef): Slot<DesignMod> {
  return {
    id: socket.id,
    label: socket.label,
    tier: socket.tier,
    question: socket.question,
    options: socket.options.map((option) => ({
      id: slug(option.short),
      name: option.short,
      icon: option.icon,
      cost: option.cost ?? 0,
      blurb: option.text,
      correct: option.correct,
      why: option.why,
      mod: option.mod,
    })),
  };
}

/** The traffic mix in one line, so the player can size the build before the first run. */
export function trafficLine(spec: WebLevel["spec"]): string {
  const parts = [`${n(spec.rps)} req/s`];
  if (spec.staticShare > 0) parts.push(`${Math.round(spec.staticShare * 100)}% images and scripts`);
  const dynamic = spec.rps * (1 - spec.staticShare);
  parts.push(`${n(dynamic * spec.readShare)} reads/s`, `${n(dynamic * (1 - spec.readShare))} writes/s`);
  if (spec.abuseShare) parts.push(`${Math.round(spec.abuseShare * 100)}% abusive`);
  if (spec.slowShare) parts.push(`${Math.round(spec.slowShare * 100)}% slow clients`);
  return parts.join(" · ");
}

/** Turn an interview problem into waves on the board and a closing quiz. */
export function interview(def: InterviewDef): WebLevel {
  const follow = def.question;
  const dive = def.deepDive;
  const slots = [
    ...(def.launch ? [slotOf(def.launch)] : []),
    slotOf({ id: "design", label: dive.label, tier: dive.tier, question: dive.question, options: dive.options }),
    ...(def.finale?.socket ? [slotOf(def.finale.socket)] : []),
  ];
  const spec = { ...def.traffic, p95Ms: def.goal.p95Ms };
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
    par: def.goal.par,
    start: def.start,
    palette: def.palette,
    spec,
    slots,
    waves: [
      {
        title: "Launch day",
        brief: `${trafficLine(spec)}. Size the build from the numbers.`,
        events: def.events,
        opens: def.launch ? [def.launch.id] : undefined,
      },
      { title: "The twist", brief: dive.twist, events: dive.events, opens: ["design"] },
      ...(def.finale
        ? [
            {
              title: def.finale.title,
              brief: def.finale.brief,
              events: def.finale.events,
              opens: def.finale.socket ? [def.finale.socket.id] : undefined,
              adds: def.finale.adds,
            },
          ]
        : []),
    ],
    quiz: [
      ...def.estimates.map((estimate) => ({ prompt: estimate.prompt, options: estimate.options, why: estimate.math })),
      { prompt: follow.prompt, options: follow.options, why: follow.options.find((option) => option.correct)?.why ?? "" },
    ],
    takeaway: def.takeaway,
  };
}
