import type { PartKind } from "./parts";

export type SimEvent =
  /** Traffic multiplies by factor. With target "abuse", only the abusive share does. */
  | { at: number; kind: "spike"; factor: number; until?: number; target?: "all" | "abuse"; label: string }
  | { at: number; kind: "kill"; part: Extract<PartKind, "server" | "replica" | "cache" | "lb" | "proxy">; label: string }
  /** The cache restarts empty and fills back up over a few seconds. */
  | { at: number; kind: "flush"; label: string }
  /** Extra writes a second on top of normal traffic, such as an import or a fan-out. */
  | { at: number; kind: "burst"; writes: number; until?: number; label: string };

/** How a design decision changes the system. Everything is optional; {} changes nothing. */
export interface DesignMod {
  /** Database writes for every write request, such as a lookup and a retry. Default 1. */
  writeCost?: number;
  /** The most writes a second the design allows, such as one locked row. */
  writeCap?: number;
  /** Replaces the level's cache hit rate. */
  cacheHitRate?: number;
  /** Share of abusive traffic that gets past the rate limiter. Default 0. */
  abuseLeak?: number;
  /** Database writes for every request that reaches the rate limiter, such as a counter row. */
  limiterDbWrites?: number;
  /** Multiplies burst writes, such as pushing one post into every follower's feed. Default 1. */
  burstFactor?: number;
  /** Share of database reads that must go to the primary. Default 0. */
  primaryReadShare?: number;
  /** A correctness bug that fails the run from the first surprise on, in one sentence. */
  flaw?: string;
  /** Queries a second each primary or shard handles, for the kind of database chosen. Default 1,000. */
  primaryQps?: number;
  /** Reads a second each replica handles. Default 1,000. */
  replicaQps?: number;
  /** On a cache miss, only one request per key goes to the database and the rest wait for it. */
  coalesce?: boolean;
}

/** The traffic a web level's board is tested against. */
export interface WebSpec {
  rps: number;
  /** Share of requests for images and scripts, which a CDN can serve. */
  staticShare: number;
  /** Share of the other requests that only read. The rest write. */
  readShare: number;
  /** Share of reads a cache can answer. */
  cacheHitRate: number;
  /** Network time from users to your servers, each way combined. */
  distanceMs: number;
  /** Share of all traffic that is abusive and a rate limiter should turn away. */
  abuseShare?: number;
  /** Share of requests from slow clients, like photo uploads over a phone network. */
  slowShare?: number;
  /** The p95 latency goal. */
  p95Ms: number;
}
