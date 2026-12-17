import type { FlowEffect, FlowMod } from "@/game/flow";
import type { Slot } from "@/game/types";

type FlowSlot = Slot<FlowMod, FlowEffect>;

export const servingSlot: FlowSlot = {
  id: "serving",
  label: "Hardware",
  tier: "fleet",
  question: "What runs the model?",
  options: [
    {
      id: "cpu",
      name: "CPU",
      icon: "🧮",
      cost: 0,
      blurb: "Each replica scores one request at a time: 250 a second",
      why: "The model is too big for CPUs. The peak would need 29 replicas.",
      mod: { unitCapacity: 250 },
    },
    {
      id: "gpu",
      name: "GPU, one at a time",
      icon: "🎮",
      cost: 100,
      blurb: "Each replica scores requests one by one on a GPU: 600 a second",
      why: "The GPU sits mostly idle between single requests, so the peak would need 12 replicas.",
      mod: { unitCapacity: 600 },
    },
    {
      id: "batching",
      name: "GPU + dynamic batching",
      icon: "📦",
      cost: 100,
      blurb: "Groups requests that arrive within 10 ms: 1,500 a second each",
      correct: true,
      why: "Batching keeps the GPU busy with requests that arrive together, for a 10 ms wait, so a few replicas cover the peak.",
      mod: { unitCapacity: 1500 },
    },
    {
      id: "big-batches",
      name: "GPU + 1 s batches",
      icon: "⏳",
      cost: 100,
      blurb: "Waits a full second to fill big batches: 2,000 a second each",
      why: "Huge batches are efficient, but every request waits up to a second, far past the latency goal.",
      mod: { unitCapacity: 2000, flaw: "Requests wait up to a second for a batch to fill, far past the 200 ms goal." },
    },
  ],
};

export const retrainSlot: FlowSlot = {
  id: "retrain",
  label: "Retraining",
  tier: "train",
  question: "What starts a retrain?",
  options: [
    {
      id: "nightly",
      name: "Every night",
      icon: "🌙",
      cost: 0,
      blurb: "A scheduled retrain at 2 AM",
      why: "Drift doesn't wait for 2 AM. Wrong answers pile up all day.",
      mod: { retrain: "nightly" },
    },
    {
      id: "hand",
      name: "By hand",
      icon: "✋",
      cost: 0,
      blurb: "Whoever sees the alert starts a retrain",
      why: "A person has to notice and then start the job, and those extra seconds of wrong answers burn the budget.",
      mod: { retrain: "hand" },
    },
    {
      id: "alert",
      name: "On a drift alert",
      icon: "🔔",
      cost: 20,
      blurb: "The monitor's alert starts the training pipeline by itself",
      correct: true,
      why: "The moment drift crosses the line, the pipeline retrains, so the bad stretch lasts seconds.",
      mod: { retrain: "alert" },
    },
  ],
};

export const modelReleaseSlot: FlowSlot = {
  id: "release",
  label: "Release",
  tier: "release",
  question: "How does a new model go live?",
  options: [
    {
      id: "swap",
      name: "Swap it in",
      icon: "🔁",
      cost: 0,
      blurb: "Every replica loads the new model at once",
      why: "Everyone gets the new model at once, so a bad one gives wrong answers to all users until it's caught.",
      mod: { rollout: "all" },
    },
    {
      id: "warm",
      name: "Keep the old one warm",
      icon: "🟦",
      cost: 60,
      blurb: "Swap, but keep the old model running to switch back instantly",
      why: "Switching back is instant, but everyone gets the bad model's answers until the monitor sees them.",
      mod: { rollout: "bluegreen" },
    },
    {
      id: "shadow",
      name: "Shadow first",
      icon: "👥",
      cost: 40,
      blurb: "Score a sample with the new model for 5 seconds, compare, then go live",
      correct: true,
      why: "Its answers are compared with the old model's before anyone sees them, so a bad model never goes live. It borrows 20% of capacity while it runs.",
      mod: { rollout: "shadow" },
    },
  ],
};
