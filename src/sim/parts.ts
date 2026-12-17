// The parts a player can place. Numbers are round on purpose: the game teaches ratios, not benchmarks.

export const TIERS = ["edge", "entry", "app", "cache", "data"] as const;
export type Tier = (typeof TIERS)[number];

export const PART_KINDS = ["cdn", "limiter", "lb", "server", "cache", "replica", "queue"] as const;
export type PartKind = (typeof PART_KINDS)[number];

export interface PartInfo {
  kind: PartKind;
  name: string;
  tier: Tier;
  cost: number;
  icon: string;
  /** One line, shown in the parts tray. */
  blurb: string;
}

export const PARTS: Record<PartKind, PartInfo> = {
  cdn: { kind: "cdn", icon: "🌍", name: "CDN", tier: "edge", cost: 60, blurb: "Serves images and scripts near your users" },
  limiter: { kind: "limiter", icon: "🚦", name: "Rate limiter", tier: "entry", cost: 40, blurb: "Turns away callers over their limit" },
  lb: { kind: "lb", icon: "🔀", name: "Load balancer", tier: "entry", cost: 50, blurb: "Spreads traffic over healthy servers" },
  server: { kind: "server", icon: "🖥️", name: "Server", tier: "app", cost: 100, blurb: "Handles 1,000 requests a second" },
  cache: { kind: "cache", icon: "⚡", name: "Cache", tier: "cache", cost: 80, blurb: "Answers repeat reads from memory" },
  replica: { kind: "replica", icon: "📚", name: "Read replica", tier: "data", cost: 150, blurb: "A copy of the database for reads" },
  queue: { kind: "queue", icon: "📬", name: "Queue", tier: "data", cost: 100, blurb: "Holds writes so the database can catch up" },
};

export const TIER_LABEL: Record<Tier, string> = {
  edge: "Edge",
  entry: "Front door",
  app: "App",
  cache: "Cache",
  data: "Database",
};

/** Requests a second one server can handle. */
export const SERVER_RPS = 1000;
/** Queries a second the primary database can handle, reads and writes together. */
export const PRIMARY_QPS = 1000;
/** Reads a second one replica can handle. */
export const REPLICA_QPS = 1000;
/** Share of the primary a queue may use to drain writes, so reads still get through. */
export const QUEUE_DRAIN_SHARE = 0.7;
/** Seconds of backlog after which queued writes count as too late. */
export const MAX_QUEUE_DELAY_S = 10;

export type Build = Record<PartKind, number>;

export function emptyBuild(): Build {
  return { cdn: 0, limiter: 0, lb: 0, server: 0, cache: 0, replica: 0, queue: 0 };
}
