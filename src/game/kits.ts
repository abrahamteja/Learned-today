import type { FlowEffect, FlowKit } from "./flow";
import type { PartDef } from "./types";

type KitPart = PartDef & { effect: FlowEffect };

function kit(base: Omit<FlowKit, "parts" | "effects">, parts: KitPart[]): FlowKit {
  return {
    ...base,
    parts: Object.fromEntries(
      parts.map((part) => [part.id, { id: part.id, name: part.name, tier: part.tier, cost: part.cost, icon: part.icon, blurb: part.blurb }]),
    ),
    effects: Object.fromEntries(parts.map((part) => [part.id, part.effect])),
  };
}

export const devopsKit = kit(
  {
    tiers: [
      { id: "ship", label: "Ship", lane: "control" },
      { id: "release", label: "Release", lane: "control" },
      { id: "watch", label: "Watch", lane: "control" },
      { id: "entry", label: "Front door", lane: "traffic" },
      { id: "fleet", label: "Servers", lane: "traffic" },
    ],
    path: ["entry", "fleet"],
    unitPart: "server",
    unit: "requests",
    rollouts: true,
  },
  [
    { id: "staging", name: "Staging", tier: "ship", cost: 60, icon: "🧪", blurb: "A copy of production that tries every deploy first", effect: { gate: ["config"] } },
    { id: "alerts", name: "Error alerts", tier: "watch", cost: 40, icon: "🚨", blurb: "Pages someone within a second of errors rising", effect: { alerts: true } },
    { id: "rollback", name: "Auto-rollback", tier: "watch", cost: 50, icon: "⏪", blurb: "Undoes a deploy the moment alerts fire", effect: { autoRollback: true } },
    { id: "lb", name: "Load balancer", tier: "entry", cost: 50, icon: "🔀", blurb: "Spreads traffic over the servers", effect: { capacity: 50000 } },
    { id: "health", name: "Health checks", tier: "entry", cost: 20, icon: "🩺", blurb: "Stops sending users to a server that died", effect: { healthChecks: true } },
    { id: "server", name: "Server", tier: "fleet", cost: 100, icon: "🖥️", blurb: "Handles 1,000 requests a second", effect: { capacity: 1000 } },
    { id: "warm", name: "Warm pool", tier: "fleet", cost: 60, icon: "🔥", blurb: "Servers waiting pre-booted, ready in 1 second instead of 3", effect: { warm: true } },
  ],
);

export const dataKit = kit(
  {
    tiers: [
      { id: "quality", label: "Quality", lane: "control" },
      { id: "orchestrate", label: "Orchestrate", lane: "control" },
      { id: "ingest", label: "Ingest", lane: "traffic" },
      { id: "process", label: "Process", lane: "traffic" },
      { id: "store", label: "Store", lane: "traffic" },
    ],
    path: ["ingest", "process", "store"],
    unitPart: "worker",
    unit: "events",
  },
  [
    { id: "registry", name: "Schema registry", tier: "quality", cost: 40, icon: "📜", blurb: "Rejects a breaking change to the event format", effect: { gate: ["schema"] } },
    { id: "airflow", name: "Orchestrator", tier: "orchestrate", cost: 60, icon: "🗓️", blurb: "Airflow: schedules batch jobs and retries the ones that fail", effect: { orchestrator: true } },
    { id: "batch", name: "Batch cluster", tier: "orchestrate", cost: 150, icon: "🏭", blurb: "Spark machines for big one-off jobs, 4,000 events a second", effect: { batchCapacity: 4000 } },
    { id: "collector", name: "Collector", tier: "ingest", cost: 40, icon: "📥", blurb: "Takes events from apps over HTTP", effect: { capacity: 20000 } },
    { id: "kafka", name: "Kafka topic", tier: "ingest", cost: 80, icon: "🪵", blurb: "A durable log that holds events until workers are ready. Starts with 1 partition", effect: { buffer: true, lanes: 1 } },
    { id: "partition", name: "Partition", tier: "ingest", cost: 20, icon: "🧩", blurb: "Lets one more worker read the topic at the same time", effect: { lanes: 1 } },
    { id: "worker", name: "Worker", tier: "process", cost: 100, icon: "⚙️", blurb: "Cleans and loads 1,000 events a second", effect: { capacity: 1000 } },
    { id: "warehouse", name: "Warehouse", tier: "store", cost: 300, icon: "🏛️", blurb: "Fast SQL for analysts, 2,000 units of work a second", effect: { capacity: 2000 } },
    { id: "lake", name: "Data lake", tier: "store", cost: 60, icon: "🌊", blurb: "Cheap files for old history, so queries skip it unless asked", effect: { scanFactor: 0.4 } },
  ],
);

export const mlKit = kit(
  {
    tiers: [
      { id: "train", label: "Train", lane: "control" },
      { id: "release", label: "Release", lane: "control" },
      { id: "watch", label: "Watch", lane: "control" },
      { id: "entry", label: "Front door", lane: "traffic" },
      { id: "fleet", label: "Model servers", lane: "traffic" },
    ],
    path: ["entry", "fleet"],
    unitPart: "replica",
    unit: "requests",
    rollouts: true,
    quality: true,
    unitsGauge: "Replicas",
  },
  [
    { id: "pipeline", name: "Training pipeline", tier: "train", cost: 80, icon: "🏭", blurb: "Retrains and tests a model in 3 seconds, instead of 10 by hand", effect: { pipeline: true } },
    { id: "rollback", name: "Auto-rollback", tier: "release", cost: 50, icon: "⏪", blurb: "Switches back to the last good model the moment the monitor fires", effect: { autoRollback: true } },
    { id: "monitor", name: "Quality monitor", tier: "watch", cost: 60, icon: "📈", blurb: "Watches predictions for drift and wrong answers, and alerts within a second", effect: { monitor: true } },
    { id: "gateway", name: "API gateway", tier: "entry", cost: 50, icon: "🔀", blurb: "Takes prediction requests and spreads them over healthy replicas", effect: { capacity: 50000, healthChecks: true } },
    { id: "replica", name: "Model replica", tier: "fleet", cost: 100, icon: "🧠", blurb: "A server running a copy of the model", effect: { capacity: 1000 } },
  ],
);

export const aiKit = kit(
  {
    tiers: [
      { id: "context", label: "Context", lane: "control" },
      { id: "test", label: "Test", lane: "control" },
      { id: "watch", label: "Watch", lane: "control" },
      { id: "entry", label: "LLM gateway", lane: "traffic" },
      { id: "fleet", label: "Model providers", lane: "traffic" },
    ],
    path: ["entry", "fleet"],
    unitPart: "llm",
    unit: "requests",
    quality: true,
    unitsGauge: "Endpoints",
    deadNote: "The gateway keeps sending requests to the provider that's down.",
  },
  [
    { id: "evals", name: "Online evals", tier: "watch", cost: 60, icon: "📈", blurb: "A judge model scores a sample of live answers and alerts within a second", effect: { monitor: true } },
    { id: "rollback", name: "Pin and roll back", tier: "watch", cost: 50, icon: "⏪", blurb: "Pins the model version and switches back to the last good one when evals fire", effect: { autoRollback: true } },
    { id: "gateway", name: "LLM gateway", tier: "entry", cost: 50, icon: "🚪", blurb: "One place that calls the model providers, with keys, limits and logs", effect: { capacity: 50000 } },
    { id: "llm", name: "Model endpoint", tier: "fleet", cost: 100, icon: "🤖", blurb: "A provider account whose rate limit is 1,000 requests a second", effect: { capacity: 1000 } },
  ],
);

export const secKit = kit(
  {
    tiers: [
      { id: "code", label: "Code", lane: "control" },
      { id: "keys", label: "Keys", lane: "control" },
      { id: "identity", label: "Identity", lane: "control" },
      { id: "entry", label: "Edge", lane: "traffic" },
      { id: "fleet", label: "Servers", lane: "traffic" },
    ],
    path: ["entry", "fleet"],
    unitPart: "server",
    unit: "requests",
  },
  [
    {
      id: "fido",
      name: "Security keys",
      tier: "identity",
      cost: 40,
      icon: "🔑",
      blurb: "Phishing-proof sign-in: every employee taps a FIDO2 key",
      effect: { gate: ["phish"], stops: "The fake page couldn't use the security key, so the stolen password got the attacker nothing." },
    },
    {
      id: "waf",
      name: "Web firewall",
      tier: "entry",
      cost: 80,
      icon: "🧱",
      blurb: "Drops bot floods and known attack patterns, like common SQL injection",
      effect: { filtersBots: true, gate: ["sqli"], stops: "The web firewall matched a known attack pattern and dropped it." },
    },
    { id: "lb", name: "Load balancer", tier: "entry", cost: 50, icon: "🔀", blurb: "Spreads traffic over the servers", effect: { capacity: 50000 } },
    { id: "server", name: "Server", tier: "fleet", cost: 100, icon: "🖥️", blurb: "Handles 1,000 requests a second", effect: { capacity: 1000 } },
  ],
);

export const flowKits = { devops: devopsKit, data: dataKit, ml: mlKit, ai: aiKit, sec: secKit };
