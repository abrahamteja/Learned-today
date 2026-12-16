import { z } from "zod";
import { TIERS } from "@/lib/types";

const id = z.string().regex(/^[a-z0-9-]+$/, "use lowercase letters, digits and dashes");
const text = z.string().trim().min(1);

/** Something the player can look at: a graph, a log tail, a config file, a command's output. */
export const ClueSchema = z.object({
  id,
  kind: z.enum(["metric", "log", "config", "trace", "note", "shell"]),
  title: text,
  /** The real command an engineer would run to see this, shown above the output. */
  command: text.optional(),
  lines: z.array(z.string()).min(1),
  /** Simulated minutes it takes to read this clue. */
  minutes: z.number().int().min(0).default(1),
  /** How an experienced engineer reads this clue. The player can open it after reading the clue. */
  insight: text,
});

/** What an action does to the system. */
const EffectSchema = z.object({
  /** fixes ends the incident; helps buys time; nothing wastes time; harms makes it worse. */
  outcome: z.enum(["fixes", "helps", "nothing", "harms"]),
  /** Change to system health, from -100 to 100, applied after the minutes pass. */
  health: z.number().int().min(-100).max(100),
  /** What happens to the system, as the player sees it. */
  feedback: text,
  /** Why it happened: the idea behind the result. */
  why: text,
});

/** Something the player can do to the system. */
export const ActionSchema = EffectSchema.extend({
  id,
  /** Worded so it does not give the answer away. */
  label: text,
  /** Simulated minutes the action takes. */
  minutes: z.number().int().min(0),
  /** Actions that must come first for this one to go as planned. */
  needs: z.array(id).default([]),
  /** What happens instead when this is done before everything in `needs`. */
  otherwise: EffectSchema.optional(),
});

/** One answer to a debrief question. */
export const ChoiceSchema = z.object({
  id,
  text,
  correct: z.boolean().default(false),
  /** Why this answer is right or wrong, pointing at the evidence. */
  why: text,
});

export const LevelSchema = z
  .object({
    id,
    zone: z.enum(["infra", "ml-ai", "security"]),
    tier: z.enum(TIERS),
    title: text,
    alert: z.object({
      title: text,
      severity: z.enum(["low", "high", "critical"]),
      summary: text,
    }),
    /** A line or two that sets the scene: the system, the team and what normal looks like. */
    briefing: text,
    startingHealth: z.number().int().min(1).max(100),
    /** Health lost per simulated minute while the incident is open. */
    healthLossPerMinute: z.number().min(0),
    /** Minutes a good on-call engineer would take. Faster than par earns full speed points. */
    parMinutes: z.number().int().min(1),
    clues: z.array(ClueSchema).min(1),
    actions: z.array(ActionSchema).min(2),
    /**
     * Fixes that take more than one action. The incident is resolved once every action in any
     * one of these sets has been taken, in any order. A single action with outcome "fixes" also resolves it.
     */
    resolvedWhen: z.array(z.array(id).min(2)).default([]),
    /** After the incident: what caused it? Exactly one answer is right. */
    diagnosis: z.object({
      question: text,
      options: z.array(ChoiceSchema).min(3).max(5),
    }),
    /** After the incident: what stops it happening again? The player picks `pick` answers. */
    prevention: z.object({
      question: text,
      pick: z.number().int().min(1),
      options: z.array(ChoiceSchema).min(3).max(6),
    }),
    rootCause: z.object({
      summary: text,
      /** Points a good write-up mentions. Used later to grade the player's own explanation. */
      keyPoints: z.array(text).min(1),
    }),
    /** The ideas this incident teaches, explained in a few sentences each. */
    concepts: z.array(z.object({ term: text, body: text })).min(1).max(4),
    /** Real commands worth knowing from this incident. */
    commands: z.array(z.object({ command: text, does: text })).default([]),
    lesson: text,
  })
  .superRefine((level, ctx) => {
    const duplicate = (ids: string[]) => ids.find((value, index) => ids.indexOf(value) !== index);

    const clue = duplicate(level.clues.map((c) => c.id));
    if (clue) ctx.addIssue({ code: "custom", path: ["clues"], message: `duplicate clue id "${clue}"` });

    const action = duplicate(level.actions.map((a) => a.id));
    if (action) ctx.addIssue({ code: "custom", path: ["actions"], message: `duplicate action id "${action}"` });

    if (!level.actions.some((a) => a.outcome === "fixes") && level.resolvedWhen.length === 0) {
      ctx.addIssue({ code: "custom", path: ["actions"], message: "at least one action must fix the incident" });
    }

    const actionIds = new Set(level.actions.map((a) => a.id));
    level.resolvedWhen.forEach((set, index) => {
      for (const ref of set) {
        if (!actionIds.has(ref)) ctx.addIssue({ code: "custom", path: ["resolvedWhen", index], message: `unknown action "${ref}"` });
      }
    });
    level.actions.forEach((a, index) => {
      for (const ref of a.needs) {
        if (!actionIds.has(ref) || ref === a.id) {
          ctx.addIssue({ code: "custom", path: ["actions", index, "needs"], message: `"${ref}" is not another action in this level` });
        }
      }
      if (a.needs.length > 0 && !a.otherwise) {
        ctx.addIssue({ code: "custom", path: ["actions", index, "otherwise"], message: "say what happens when this is done too early" });
      }
    });
    if (!level.actions.some((a) => a.outcome !== "fixes")) {
      ctx.addIssue({ code: "custom", path: ["actions"], message: "at least one action must be a wrong or partial choice" });
    }

    for (const key of ["diagnosis", "prevention"] as const) {
      const options = level[key].options;
      const option = duplicate(options.map((o) => o.id));
      if (option) ctx.addIssue({ code: "custom", path: [key, "options"], message: `duplicate option id "${option}"` });
    }

    const rightDiagnoses = level.diagnosis.options.filter((o) => o.correct).length;
    if (rightDiagnoses !== 1) {
      ctx.addIssue({ code: "custom", path: ["diagnosis", "options"], message: `exactly one answer must be correct, found ${rightDiagnoses}` });
    }

    const { pick, options } = level.prevention;
    const rightPreventions = options.filter((o) => o.correct).length;
    if (rightPreventions !== pick) {
      ctx.addIssue({ code: "custom", path: ["prevention", "options"], message: `pick is ${pick} but ${rightPreventions} answers are correct` });
    }
    if (pick >= options.length) {
      ctx.addIssue({ code: "custom", path: ["prevention", "pick"], message: "pick must leave at least one wrong answer" });
    }
  });

export type Clue = z.infer<typeof ClueSchema>;
export type Action = z.infer<typeof ActionSchema>;
export type Effect = z.infer<typeof EffectSchema>;
export type Choice = z.infer<typeof ChoiceSchema>;
export type Level = z.infer<typeof LevelSchema>;
/** A level as written in a JSON file, before defaults are filled in. */
export type LevelInput = z.input<typeof LevelSchema>;

/** Parse and check a level file. Throws with every problem listed if it is invalid. */
export function parseLevel(input: unknown): Level {
  const result = LevelSchema.safeParse(input);
  if (!result.success) {
    const where = typeof input === "object" && input && "id" in input ? ` "${String(input.id)}"` : "";
    const problems = result.error.issues.map((issue) => `${issue.path.join(".") || "level"}: ${issue.message}`);
    throw new Error(`Invalid level${where}:\n- ${problems.join("\n- ")}`);
  }
  return result.data;
}
