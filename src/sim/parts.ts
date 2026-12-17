// The parts a player can place. Numbers are round on purpose: the game teaches ratios, not benchmarks.

export const TIERS = ["edge", "entry", "app", "cache", "data"] as const;
export type Tier = (typeof TIERS)[number];

export const PART_KINDS = ["dns", "cdn", "limiter", "lb", "proxy", "server", "pooler", "cache", "replica", "shard", "queue"] as const;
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
  dns: { kind: "dns", icon: "🧭", name: "DNS failover", tier: "edge", cost: 20, blurb: "Health-checks each front door and stops handing out a dead one's address" },
  cdn: { kind: "cdn", icon: "🌍", name: "CDN", tier: "edge", cost: 60, blurb: "Serves images and scripts from near your users" },
  limiter: { kind: "limiter", icon: "🚦", name: "Rate limiter", tier: "entry", cost: 40, blurb: "Turns away callers over their limit with a 429" },
  lb: { kind: "lb", icon: "🔀", name: "L4 load balancer", tier: "entry", cost: 50, blurb: "Spreads connections over servers, 50,000 requests a second" },
  proxy: { kind: "proxy", icon: "🛡️", name: "Reverse proxy", tier: "entry", cost: 70, blurb: "L7: buffers slow uploads so servers don't wait, 10,000 requests a second" },
  server: { kind: "server", icon: "🖥️", name: "Server", tier: "app", cost: 100, blurb: "1,000 requests a second. Opens 50 database connections" },
  pooler: { kind: "pooler", icon: "🧵", name: "Connection pooler", tier: "app", cost: 40, blurb: "PgBouncer: shares a few database connections among all servers" },
  cache: { kind: "cache", icon: "⚡", name: "Cache", tier: "cache", cost: 80, blurb: "Redis: answers repeat reads from memory" },
  replica: { kind: "replica", icon: "📚", name: "Read replica", tier: "data", cost: 150, blurb: "A copy of the database: 1,000 more reads a second, no writes" },
  shard: { kind: "shard", icon: "🧩", name: "Shard", tier: "data", cost: 300, blurb: "Another primary that owns a slice of the keys: 1,000 more writes a second" },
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
/** Requests a second one L4 load balancer or one reverse proxy can pass. */
export const LB_RPS = 50000;
export const PROXY_RPS = 10000;
/** Connections each primary accepts, and connections each server opens without a pooler. */
export const DB_CONNECTIONS = 300;
export const CONNECTIONS_PER_SERVER = 50;
/** A slow client ties up a server this many times longer than a fast one, unless a proxy buffers it. */
export const SLOW_CLIENT_COST = 4;
/** Seconds a flushed cache takes to fill back up. */
export const CACHE_WARMUP_S = 6;

export type Build = Record<PartKind, number>;

export function emptyBuild(): Build {
  return { dns: 0, cdn: 0, limiter: 0, lb: 0, proxy: 0, server: 0, pooler: 0, cache: 0, replica: 0, shard: 0, queue: 0 };
}
