import type { FlowLevel } from "@/game/level";
import { alertSlot, migrationSlot, releaseSlot, scaleSlot, testsSlot } from "./devops-slots";

// World 2: DevOps. Ship changes and survive load without spending the error budget.

const base = { engine: "flow" as const, world: 2 };

export const world2: FlowLevel[] = [
  {
    ...base,
    id: "2-1",
    number: 1,
    title: "CI/CD pipeline",
    prompt: "Design how code gets from a laptop to production for a team that ships all day.",
    brief: "Two bad deploys are on their way. Your pipeline has to stop both before users see them.",
    teaches: "CI gates, staging, safe pipelines",
    facts: [
      "12 engineers ship about 30 times a day",
      "3,000 requests a second",
      "Deploys replace one server at a time",
      "No alerts yet: users report problems after about 10 seconds",
      "Rolling back by hand takes 4 seconds",
    ],
    spec: { kit: "devops", rate: 3000, sloPct: 99.5, rollout: "rolling" },
    budget: 130,
    par: 100,
    start: { lb: 1, server: 4 },
    palette: ["staging", "server"],
    slots: [testsSlot],
    waves: [
      {
        title: "The broken button",
        brief: "A change that breaks the checkout button is about to merge. The tests would catch it, if they run in time.",
        opens: ["tests"],
        events: [{ at: 8, kind: "change", tags: ["test"], errorRate: 0.5, label: "A deploy with a broken checkout button is going out!" }],
      },
      {
        title: "The wrong database",
        brief: "A config change points production at the wrong database. Every test passes, because tests use a fake one.",
        events: [{ at: 10, kind: "change", tags: ["config"], errorRate: 1, label: "A deploy points production at the wrong database!" }],
      },
    ],
    quiz: [
      {
        prompt: "30 deploys a day, and 1 in 50 has a bug tests would catch. Without a gate, about how many reach users in a 5-day week?",
        options: [{ text: "About 0.3" }, { text: "About 3", correct: true }, { text: "About 30" }, { text: "About 150" }],
        why: "30 a day × 5 days is 150 deploys. One in 50 of those is 3 bugs a week reaching users.",
      },
      {
        prompt: "What does a staging environment catch that unit tests miss?",
        options: [
          { text: "Problems that only show with real settings, like a wrong database address", correct: true },
          { text: "Slow unit tests" },
          { text: "Typos in code review comments" },
        ],
        why: "Unit tests run against fakes. Staging runs the real build with production-like config and services.",
      },
      {
        prompt: "The test suite takes 45 minutes and people skip it. What's the best fix?",
        options: [
          { text: "Run fast tests on every pull request, and the slow suite before release", correct: true },
          { text: "Delete the slow tests" },
          { text: "Run all tests once a week" },
        ],
        why: "Fast feedback on every change keeps the gate in place; the slow suite still runs, just less often.",
      },
    ],
    takeaway: "Make the pipeline the gate: tests block merges, and staging catches what only shows in a real environment.",
  },
  {
    ...base,
    id: "2-2",
    number: 2,
    title: "Canary deploys",
    prompt: "Design the release process for a checkout service that can't go down.",
    brief: "Ship two versions under live traffic. One of them is broken in a way only real users trigger.",
    teaches: "Rolling, canary and blue-green releases, safe schema changes",
    facts: [
      "3,500 requests a second on 4 servers",
      "Error alerts page someone within a second",
      "Rolling back by hand takes 4 seconds",
      "Goal: 99.5% of requests succeed",
    ],
    spec: { kit: "devops", rate: 3500, sloPct: 99.5 },
    budget: 80,
    par: 60,
    start: { lb: 1, server: 4, alerts: 1 },
    palette: ["server", "staging", "rollback"],
    slots: [releaseSlot, migrationSlot],
    waves: [
      {
        title: "A routine deploy",
        brief: "A good version ships at 8 seconds. Pick how it rolls out without dropping anyone.",
        opens: ["release"],
        events: [{ at: 8, kind: "change", tags: ["prod"], errorRate: 0, label: "A new version is shipping." }],
      },
      {
        title: "Broken only in production",
        brief: "The next version fails 40% of real users' requests. Tests and staging both passed it.",
        events: [{ at: 8, kind: "change", tags: ["prod"], errorRate: 0.4, label: "This version breaks checkout for 40% of real users!" }],
      },
      {
        title: "The column rename",
        brief: "At 8 seconds a deploy renames a database column. Old and new servers run side by side while it rolls out.",
        opens: ["migration"],
        events: [{ at: 8, kind: "change", tags: ["schema"], errorRate: 0, label: "A deploy that renames orders.total is rolling out." }],
      },
    ],
    quiz: [
      {
        prompt: "A canary gets 5% of traffic and fails 40% of its requests. What share of all requests fail?",
        options: [{ text: "0.4%" }, { text: "2%", correct: true }, { text: "20%" }, { text: "40%" }],
        why: "5% of traffic × 40% failing is 2% of all requests, instead of 40% with an all-at-once deploy.",
      },
      {
        prompt: "Why did the rolling deploy overload the fleet?",
        options: [
          { text: "Each restart takes a server out, so you need spare capacity to roll", correct: true },
          { text: "New versions use more CPU" },
          { text: "The load balancer stops during deploys" },
        ],
        why: "With 4 servers for 3,500 requests, losing one to a restart leaves 3,000. Rolling needs a spare.",
      },
      {
        prompt: "Blue-green rolls back instantly. Why didn't it protect users from the broken version?",
        options: [
          { text: "It sent every user to the new version until someone noticed", correct: true },
          { text: "Rolling back blue-green takes minutes" },
          { text: "It only works with a canary" },
        ],
        why: "Blue-green limits the time a bad version is live, but not how many users it reaches. A canary limits both.",
      },
    ],
    takeaway: "Limit the blast radius: release to a few users first, and widen only when the numbers look clean.",
  },
  {
    ...base,
    id: "2-3",
    number: 3,
    title: "Autoscaling",
    prompt: "Design for a TV ad that sends four times the traffic for a few minutes.",
    brief: "You can't afford servers for the peak all day. Make the fleet grow when it's needed.",
    teaches: "Autoscaling signals, boot time, warm pools",
    facts: [
      "2,000 requests a second normally, on 3 servers",
      "The ad airs at 10 seconds and ramps traffic to 4×",
      "A new server takes 3 seconds to boot",
      "Goal: 99% of requests succeed",
    ],
    spec: { kit: "devops", rate: 2000, sloPct: 99, schedule: { from: 8, to: 24 } },
    budget: 180,
    par: 140,
    start: { lb: 1, server: 3 },
    palette: ["server", "warm"],
    slots: [scaleSlot],
    waves: [
      {
        title: "The ad airs",
        brief: "Traffic ramps to 8,000 requests a second over 4 seconds, right when marketing said it would.",
        opens: ["scale"],
        events: [{ at: 10, kind: "spike", factor: 4, ramp: 4, until: 22, label: "The ad just aired!" }],
      },
      {
        title: "Nobody saw it coming",
        brief: "A video about you goes viral at 5 seconds. Traffic triples in 3 seconds, with no warning.",
        events: [{ at: 5, kind: "spike", factor: 3, ramp: 3, until: 20, label: "A video about you just went viral!" }],
      },
    ],
    quiz: [
      {
        prompt: "Traffic hits 8,000 requests a second. Each server handles 1,000, kept at most 80% busy. How many servers?",
        options: [{ text: "8" }, { text: "10", correct: true }, { text: "16" }, { text: "80" }],
        why: "At 80%, each server takes 800 a second. 8,000 ÷ 800 is 10 servers.",
      },
      {
        prompt: "Why scale on requests per server rather than CPU here?",
        options: [
          { text: "Requests rise before CPU shows it, so new servers start sooner", correct: true },
          { text: "CPU can't be measured in the cloud" },
          { text: "Request-based scaling is cheaper per server" },
        ],
        why: "CPU lags the load and step scaling adds one server at a time. Request rate says how many you need right now.",
      },
      {
        prompt: "What does a warm pool trade for faster scale-up?",
        options: [
          { text: "Paying for some idle, pre-booted servers", correct: true },
          { text: "Weaker security" },
          { text: "Slower deploys" },
        ],
        why: "Pre-booted servers cost money while they wait, but they join in a second instead of three.",
      },
    ],
    takeaway: "Scale on the signal that moves first, and keep a warm pool when boot time is longer than the ramp.",
  },
  {
    ...base,
    id: "2-4",
    number: 4,
    title: "Monitoring",
    prompt: "Design monitoring for a payments API so you hear about problems before customers do.",
    brief: "A server dies, then a bad deploy starts failing payments. Spot both before the budget runs out.",
    teaches: "Health checks, symptom alerts, auto-rollback",
    facts: [
      "3,000 requests a second on 4 servers",
      "Deploys replace one server at a time",
      "Users complain about 10 seconds into a problem",
      "Rolling back by hand takes 4 seconds",
      "Goal: 99% of payments succeed",
    ],
    spec: { kit: "devops", rate: 3000, sloPct: 99, rollout: "rolling" },
    budget: 140,
    par: 110,
    start: { lb: 1, server: 4 },
    palette: ["health", "rollback", "server"],
    slots: [alertSlot],
    waves: [
      {
        title: "A disk fails",
        brief: "A server dies at 8 seconds. The load balancer doesn't know.",
        events: [{ at: 8, kind: "kill", part: "server", label: "A server's disk just failed!" }],
      },
      {
        title: "A quiet bad deploy",
        brief: "A deploy starts failing 15% of payments. It fails fast, so the servers look calm.",
        opens: ["alerts"],
        events: [{ at: 6, kind: "change", tags: ["prod"], errorRate: 0.15, label: "A deploy that fails 15% of payments is rolling out." }],
      },
    ],
    quiz: [
      {
        prompt: "An SLO of 99.9% over 30 days allows about how much downtime?",
        options: [{ text: "About 4 minutes" }, { text: "About 43 minutes", correct: true }, { text: "About 7 hours" }, { text: "About 3 days" }],
        why: "30 days is 43,200 minutes. 0.1% of that is about 43 minutes of error budget.",
      },
      {
        prompt: "Which signal should wake someone up at night?",
        options: [
          { text: "Users seeing errors or slow pages", correct: true },
          { text: "CPU above 80%" },
          { text: "A disk half full" },
        ],
        why: "Page on symptoms users feel. Causes like CPU belong on dashboards, or they page people for nothing.",
      },
      {
        prompt: "What do load balancer health checks protect against?",
        options: [
          { text: "Sending users to a server that's down", correct: true },
          { text: "Bad code in a deploy" },
          { text: "Traffic spikes" },
        ],
        why: "A dead server that still gets its share of traffic fails every request sent to it.",
      },
    ],
    takeaway: "Alert on what users feel, like errors and latency, and let automation undo a bad deploy before a person could.",
  },
  {
    ...base,
    id: "2-5",
    number: 5,
    title: "Black Friday deploy",
    boss: true,
    prompt: "It's the busiest hour of the year, and a hotfix has to ship.",
    brief: "Traffic doubles, two risky deploys go out, and a server dies. Hold 99.5% through all of it.",
    teaches: "Everything at once: gates, canaries, autoscaling, health checks",
    facts: [
      "3,000 requests a second, doubling over 4 seconds and staying there",
      "4 servers; new ones take 3 seconds to boot",
      "A hotfix must ship during the peak",
      "Rolling back by hand takes 4 seconds",
      "Goal: 99.5% of requests succeed",
    ],
    spec: { kit: "devops", rate: 3000, sloPct: 99.5 },
    budget: 310,
    par: 280,
    start: { lb: 1, server: 4 },
    palette: ["server", "warm", "health", "alerts", "rollback", "staging"],
    slots: [releaseSlot, scaleSlot, testsSlot],
    waves: [
      {
        title: "Doors open",
        brief: "Traffic doubles and stays there. A small, good hotfix ships at 15 seconds.",
        opens: ["release", "scale"],
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 4, label: "Black Friday doors are open!" },
          { at: 15, kind: "change", tags: ["prod"], errorRate: 0, label: "A small hotfix is shipping." },
        ],
      },
      {
        title: "Two bad builds",
        brief: "A build with a failing test is about to ship, then one that breaks checkout for 30% of real users.",
        opens: ["tests"],
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 4, label: "Black Friday doors are open!" },
          { at: 8, kind: "change", tags: ["test"], errorRate: 0.5, label: "A hotfix with a failing test is ready to go." },
          { at: 16, kind: "change", tags: ["prod"], errorRate: 0.3, label: "Another deploy breaks checkout for 30% of users!" },
        ],
      },
      {
        title: "A server dies at peak",
        brief: "At the height of it a server dies, and another bad deploy goes out.",
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 4, label: "Black Friday doors are open!" },
          { at: 10, kind: "kill", part: "server", label: "A server just died!" },
          { at: 14, kind: "change", tags: ["prod"], errorRate: 0.3, label: "Another deploy breaks checkout for 30% of users!" },
        ],
      },
    ],
    quiz: [
      {
        prompt: "Peak is 6,000 requests a second and a server handles 1,000. How many servers with 25% headroom?",
        options: [{ text: "6" }, { text: "8", correct: true }, { text: "12" }, { text: "24" }],
        why: "With 25% spare, each server takes 750 a second. 6,000 ÷ 750 is 8 servers.",
      },
      {
        prompt: "At peak, the canary shows 3% errors and the old version 0.1%. What do you do?",
        options: [
          { text: "Roll the canary back and investigate", correct: true },
          { text: "Ship it wider, since 3% is small" },
          { text: "Silence the alert until the peak is over" },
        ],
        why: "The canary exists to catch exactly this. 3% against a 0.1% baseline is thirty times worse.",
      },
      {
        prompt: "Why do teams freeze risky deploys during the busiest hour?",
        options: [
          { text: "That's when a mistake reaches the most people and costs the most", correct: true },
          { text: "Servers deploy more slowly under load" },
          { text: "Alerts don't work during peaks" },
        ],
        why: "Same bug, more users. Freezes cut risk when the blast radius is largest; only urgent fixes go out, carefully.",
      },
    ],
    takeaway: "At peak every safety net matters: tests gate, canaries limit the blast radius, autoscaling covers the surge, and health checks route around failures.",
  },
];
