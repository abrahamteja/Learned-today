import type { FlowEffect, FlowMod } from "@/game/flow";
import type { Slot } from "@/game/types";

type FlowSlot = Slot<FlowMod, FlowEffect>;

export const testsSlot: FlowSlot = {
  id: "tests",
  label: "Tests",
  tier: "ship",
  question: "When do the automated tests run?",
  optional: true,
  options: [
    {
      id: "nightly",
      name: "Nightly run",
      icon: "🌙",
      cost: 30,
      blurb: "The whole suite runs once a night",
      why: "A nightly run finds the bug after it has already shipped. Tests only protect users if they block the merge.",
    },
    {
      id: "gate",
      name: "Block merges",
      icon: "✅",
      cost: 40,
      blurb: "Tests run on every pull request, and red blocks the merge",
      correct: true,
      why: "A failing test stops the merge, so a bug the tests can see never reaches users.",
      effect: { gate: ["test"] },
    },
    {
      id: "after",
      name: "After deploy",
      icon: "🔁",
      cost: 30,
      blurb: "Tests run against production once the deploy is out",
      why: "Testing after the deploy means real users meet the bug first.",
    },
  ],
};

export const releaseSlot: FlowSlot = {
  id: "release",
  label: "Release",
  tier: "release",
  question: "How does a new version reach users?",
  options: [
    {
      id: "all",
      name: "All at once",
      icon: "🧨",
      cost: 0,
      blurb: "Restart every server on the new version together",
      why: "Every server restarts at the same moment, so for a second nobody is serving, and a bad version reaches everyone.",
      mod: { rollout: "all" },
    },
    {
      id: "rolling",
      name: "Rolling",
      icon: "🔄",
      cost: 0,
      blurb: "Replace servers one at a time",
      why: "One server is always restarting, so you need a spare, and a bad version still reaches most users before anyone rolls back.",
      mod: { rollout: "rolling" },
    },
    {
      id: "canary",
      name: "Canary",
      icon: "🐤",
      cost: 40,
      blurb: "Start new servers alongside, send them 5% of users, widen if healthy",
      correct: true,
      why: "New servers start before old ones stop, and a bad version only ever touches 5% of users before it's pulled.",
      mod: { rollout: "canary" },
    },
    {
      id: "bluegreen",
      name: "Blue-green",
      icon: "🟦",
      cost: 250,
      blurb: "A full second fleet; flip all traffic to it at once",
      why: "Switching and switching back are instant, but the flip sends every user to the new version until someone notices.",
      mod: { rollout: "bluegreen" },
    },
  ],
};

export const scaleSlot: FlowSlot = {
  id: "scale",
  label: "Autoscaler",
  tier: "fleet",
  question: "What tells the autoscaler to add servers?",
  optional: true,
  options: [
    {
      id: "cpu",
      name: "On CPU",
      icon: "📈",
      cost: 80,
      blurb: "Add a server once CPU stays above 80% for three seconds",
      why: "CPU only shows the problem once servers are already busy, and adding one server at a time can't keep up with a steep ramp.",
      effect: { autoscale: "cpu" },
    },
    {
      id: "requests",
      name: "On requests",
      icon: "📊",
      cost: 80,
      blurb: "Keep each server at 80% of what it can handle, measured every second",
      correct: true,
      why: "Request rate moves first, and it says exactly how many servers are needed, so the fleet grows in one jump.",
      effect: { autoscale: "requests" },
    },
    {
      id: "schedule",
      name: "On a schedule",
      icon: "📅",
      cost: 60,
      blurb: "Scale up ahead of the peak you expect",
      why: "Great for peaks you know about, useless for the ones you don't.",
      effect: { autoscale: "schedule" },
    },
  ],
};

export const alertSlot: FlowSlot = {
  id: "alerts",
  label: "Alerting",
  tier: "watch",
  question: "What pages someone?",
  options: [
    {
      id: "cpu",
      name: "CPU alert",
      icon: "🌡️",
      cost: 40,
      blurb: "Page when CPU passes 80%",
      why: "A bug that fails requests fast doesn't raise CPU, so this alert stays quiet while users see errors.",
    },
    {
      id: "errors",
      name: "Error-rate alert",
      icon: "🚨",
      cost: 40,
      blurb: "Page when more than 1% of requests fail",
      correct: true,
      why: "It watches what users actually feel, so it fires within a second of a bad deploy.",
      effect: { alerts: true },
    },
    {
      id: "report",
      name: "Weekly report",
      icon: "📧",
      cost: 10,
      blurb: "An email every Monday with last week's numbers",
      why: "A report is for trends, not emergencies. Users find the problem first.",
    },
  ],
};

export const migrationSlot: FlowSlot = {
  id: "migration",
  label: "Schema change",
  tier: "ship",
  question: "How do you rename a column that running servers still read?",
  options: [
    {
      id: "rename",
      name: "Rename in one step",
      icon: "✏️",
      cost: 0,
      blurb: "Run ALTER TABLE … RENAME as part of the deploy",
      why: "During the rollout, old servers still ask for the old column name, and every query they send fails.",
      mod: { flaw: "Old servers still query orders.total, which no longer exists, so their checkouts fail until the rollout ends." },
    },
    {
      id: "window",
      name: "Maintenance window",
      icon: "🚧",
      cost: 0,
      blurb: "Take checkout down, migrate, then bring it back",
      why: "Nothing reads a half-changed table, but checkout is down for the whole migration, far past the error budget.",
      mod: { flaw: "Checkout was down for the maintenance window, which spent the whole error budget." },
    },
    {
      id: "expand",
      name: "Expand, then contract",
      icon: "🪜",
      cost: 20,
      blurb: "Add the new column, write both, backfill, switch reads, drop the old one later",
      correct: true,
      why: "Old and new servers both work at every step, so the rollout never breaks a request.",
    },
  ],
};
