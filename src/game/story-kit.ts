import type { StoryKit } from "./story";
import type { PartDef } from "./types";

// The parts of Story mode. Numbers are round on purpose: the game teaches ratios, not benchmarks.

type StoryPart = PartDef & { review?: string };

const parts: StoryPart[] = [
  // Security
  { id: "tls", name: "HTTPS certificate", tier: "secure", cost: 20, icon: "🔒", blurb: "Encrypts traffic between customers and your servers", review: "customers send passwords and card numbers in plain text. Turn on HTTPS on the customer connection." },
  { id: "secrets", name: "Secrets manager", tier: "secure", cost: 40, icon: "🗝️", blurb: "Keeps passwords and API keys out of the code", review: "your database password and payment key sit in the code. Use a secrets manager." },
  { id: "waf", name: "Web firewall", tier: "secure", cost: 50, icon: "🧱", blurb: "WAF: drops bot floods and known attack patterns at the edge", review: "a public shop with no web firewall will be scraped and attacked. Add a WAF." },
  { id: "mesh", name: "Service mesh", tier: "secure", cost: 80, icon: "🕸️", blurb: "mTLS between services: every call is encrypted and proves who's calling", review: "services talk in plain text and trust anyone inside the network. Turn on mTLS between services." },
  // Logs and alerts
  { id: "logs", name: "Logging", tier: "watch", cost: 20, icon: "📜", blurb: "A searchable record of every request and error", review: "there are no logs, so when something breaks nobody can tell why." },
  { id: "alerts", name: "Alerts", tier: "watch", cost: 30, icon: "🚨", blurb: "Uptime checks that page someone within a second of errors rising", review: "nothing tells you the site is down. Customers will, hours later." },
  { id: "metrics", name: "Dashboards", tier: "watch", cost: 40, icon: "📊", blurb: "Live charts of traffic, errors and load on every part", review: "you can't see traffic, errors or load, so you're scaling blind." },
  { id: "tracing", name: "Tracing", tier: "watch", cost: 50, icon: "🧵", blurb: "Follows one request across every service it touches", review: "with many services and no tracing, nobody can find which one is slow." },
  { id: "status", name: "Status page", tier: "watch", cost: 20, icon: "📣", blurb: "Tells customers what's broken and when it'll be fixed", review: "during an outage customers hear nothing, so they flood support and social media." },
  { id: "oncall", name: "On-call rotation", tier: "watch", cost: 30, icon: "📟", blurb: "Someone is always ready to respond, day or night", review: "alerts page nobody at 3 AM. Set up an on-call rotation." },
  // Deploys
  { id: "ci", name: "CI pipeline", tier: "ship", cost: 60, icon: "🧪", blurb: "Runs the tests on every change and blocks a merge that fails" },
  // Data
  { id: "backups", name: "Backups", tier: "keep", cost: 30, icon: "💾", blurb: "Copies the database every hour, kept somewhere else", review: "there are no backups. One bad command and every order is gone." },
  { id: "events", name: "Analytics events", tier: "keep", cost: 30, icon: "📈", blurb: "Records what customers view and buy, for the business", review: "the business can't tell what sells. Record analytics events." },
  { id: "objstore", name: "Object storage", tier: "keep", cost: 20, icon: "🪣", blurb: "S3-style storage for files: photos, exports and backups, by the billion" },
  { id: "warehouse", name: "Warehouse", tier: "keep", cost: 120, icon: "🏬", blurb: "A separate database for reports, kept fresh from production" },
  // Edge
  { id: "dns", name: "DNS", tier: "edge", cost: 10, icon: "🧭", blurb: "Turns rootcart.shop into your server's address" },
  { id: "cdn", name: "CDN", tier: "edge", cost: 60, icon: "🌍", blurb: "Serves plant photos and scripts from near each customer" },
  { id: "failover", name: "DNS failover", tier: "edge", cost: 20, icon: "🔁", blurb: "Health-checks each region and sends users to one that's up" },
  { id: "region", name: "Second region", tier: "edge", cost: 400, icon: "🗺️", blurb: "A full copy of your system in another part of the country" },
  // Front door
  { id: "lb", name: "Load balancer", tier: "entry", cost: 50, icon: "🔀", blurb: "Spreads requests over servers and skips dead ones" },
  { id: "limiter", name: "Rate limiter", tier: "entry", cost: 40, icon: "🚦", blurb: "Turns away callers over their limit with a 429" },
  { id: "gateway", name: "API gateway", tier: "entry", cost: 60, icon: "🚪", blurb: "One front door: checks logins, limits callers, routes to services", review: "the app and partners call every service directly, each checking logins its own way. Add an API gateway." },
  // Services
  { id: "server", name: "App server", tier: "app", cost: 100, icon: "🖥️", blurb: "Runs your app: 1,000 requests a second" },
  { id: "pay", name: "Payments service", tier: "app", cost: 100, icon: "💳", blurb: "Checkout on its own servers: 1,000 requests a second" },
  { id: "orders", name: "Orders service", tier: "app", cost: 100, icon: "📦", blurb: "Orders on their own servers: 1,000 requests a second" },
  { id: "autoscale", name: "Autoscaler", tier: "app", cost: 60, icon: "📶", blurb: "Adds up to 8 app servers when load rises. New ones boot in 3 seconds" },
  { id: "warm", name: "Warm pool", tier: "app", cost: 40, icon: "🔥", blurb: "Servers waiting pre-booted, ready in 1 second instead of 3" },
  // Cache
  { id: "cache", name: "Cache", tier: "cache", cost: 80, icon: "⚡", blurb: "Redis: answers repeat reads from memory" },
  // Database
  { id: "db", name: "Database", tier: "db", cost: 150, icon: "🗄️", blurb: "Postgres primary: 1,000 queries a second, reads and writes" },
  { id: "replica", name: "Read replica", tier: "db", cost: 150, icon: "📚", blurb: "A copy of the database for reads: 1,000 more a second" },
  { id: "standby", name: "Standby database", tier: "db", cost: 120, icon: "🛟", blurb: "Kept in sync, takes over in 2 seconds if the primary dies" },
  { id: "shard", name: "Shard", tier: "db", cost: 300, icon: "🧩", blurb: "Another primary that owns a slice of the data: 1,000 more queries" },
  { id: "svcdb", name: "Service database", tier: "db", cost: 100, icon: "🗃️", blurb: "One service's own database, so others can't break it" },
  // Background work
  { id: "queue", name: "Job queue", tier: "jobs", cost: 50, icon: "📬", blurb: "Holds slow work like emails until a worker is free" },
  { id: "worker", name: "Worker", tier: "jobs", cost: 60, icon: "👷", blurb: "Does queued jobs: 500 a second" },
  { id: "scheduler", name: "Workflow scheduler", tier: "jobs", cost: 40, icon: "🗓️", blurb: "Runs DAGs: jobs in order, on a schedule, retried when one fails" },
  { id: "bus", name: "Event bus", tier: "jobs", cost: 100, icon: "🪵", blurb: "Kafka: one event, read by every service that cares" },
];

export const storyKit: StoryKit = {
  tiers: [
    { id: "secure", label: "Security", lane: "control" },
    { id: "watch", label: "Logs & alerts", lane: "control" },
    { id: "keep", label: "Data", lane: "control" },
    { id: "ship", label: "Deploys", lane: "control" },
    { id: "edge", label: "Edge", lane: "traffic" },
    { id: "entry", label: "Front door", lane: "traffic" },
    { id: "app", label: "Services", lane: "traffic" },
    { id: "cache", label: "Cache", lane: "traffic" },
    { id: "db", label: "Database", lane: "traffic" },
    { id: "jobs", label: "Background", lane: "traffic" },
  ],
  parts: Object.fromEntries(
    parts.map((part) => [part.id, { id: part.id, name: part.name, tier: part.tier, cost: part.cost, icon: part.icon, blurb: part.blurb }]),
  ),
  review: Object.fromEntries(parts.filter((part) => part.review).map((part) => [part.id, part.review!])),
};
