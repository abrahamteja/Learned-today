import type { StoryKit } from "./story";

// Story mode's board. It starts empty, and you put each part into the request flow yourself:
// the edge where customers arrive, the front door, the services, the cache, the database, the
// background jobs, or the operations row that watches it all. A part only works in the part of
// the flow where it belongs, and only when what it depends on is there too: a load balancer needs
// servers behind it, a replica needs a database to copy, alerts need logs or dashboards to read.
// Under the hood the parts are wired the way a senior engineer would wire them, and the same
// wiring rules decide what actually takes traffic.

/** The customers. Always on the canvas, and every request starts here. */
export const USERS = "users";

export const COLS = 4;
export const ROWS = 10;
/** Where the customers sit: the top row, second column. */
export const USERS_CELL = 1;

export interface Canvas {
  /** The grid cell of each part on the canvas, by part id. Cells count left to right, top to bottom. */
  cells: Record<string, number>;
  /** Copies of each part. */
  counts: Record<string, number>;
  /** Copies you already had when the level began: they're paid for and can't be sold. */
  owned: Record<string, number>;
  /** Links as "from>to". */
  links: string[];
  /** Where in the flow you put each part, by part id: a FLOW_ROWS id. */
  rows?: Record<string, string>;
  /** The technology each part runs as, by part id: a kinds.ts id, like "postgres". Unset means the default. */
  kinds?: Record<string, string>;
  /** What a build like the last level's would have cost, when you start this level without it. Counts as already spent. */
  credit?: number;
}

export const emptyCanvas = (): Canvas => ({ cells: {}, counts: {}, owned: {}, links: [], rows: {} });

/** The request flow, top to bottom, plus the operations row that watches it. */
export const FLOW_ROWS = [
  { id: "edge", label: "Edge" },
  { id: "entry", label: "Front door" },
  { id: "app", label: "Services" },
  { id: "cache", label: "Cache" },
  { id: "db", label: "Database" },
  { id: "jobs", label: "Background" },
  { id: "ops", label: "Operations" },
] as const;

export const rowLabel = (row: string) => FLOW_ROWS.find((r) => r.id === row)?.label ?? row;

/** Where each part works in the flow. The first is where it usually goes. */
const WORKS_IN: Record<string, string[]> = {
  dns: ["edge"],
  cdn: ["edge"],
  failover: ["edge"],
  region: ["edge"],
  tls: ["edge", "entry"],
  waf: ["edge", "entry"],
  limiter: ["entry", "edge"],
  lb: ["entry"],
  gateway: ["entry"],
  server: ["app"],
  pay: ["app"],
  orders: ["app"],
  autoscale: ["app"],
  warm: ["app"],
  secrets: ["app"],
  mesh: ["app"],
  events: ["app", "jobs"],
  cache: ["cache"],
  db: ["db"],
  replica: ["db"],
  standby: ["db"],
  shard: ["db"],
  svcdb: ["db"],
  backups: ["db"],
  warehouse: ["db", "jobs"],
  objstore: ["db", "jobs"],
  scheduler: ["jobs"],
  queue: ["jobs"],
  bus: ["jobs"],
  worker: ["jobs"],
  logs: ["ops", "app"],
  metrics: ["ops"],
  tracing: ["ops", "app"],
  alerts: ["ops"],
  oncall: ["ops"],
  status: ["ops"],
  ci: ["ops"],
};

/** The parts of the flow where a part does its job. */
export const worksIn = (id: string): string[] => WORKS_IN[id] ?? ["app"];

/** Where a part usually goes. */
export const homeRow = (id: string): string => worksIn(id)[0];

/**
 * Security that lives on a connection, not in a box: HTTPS on the customers' connection to your
 * site, and mTLS on the calls between your services. The engine still counts each as a part, but
 * the board sets it on the connection, so it never sits in a row.
 */
export const CONNECTIONS = [
  { id: "customer", part: "tls", label: "Customer connection", off: "Plain HTTP", on: "HTTPS" },
  { id: "services", part: "mesh", label: "Between services", off: "Plain calls", on: "mTLS" },
] as const;
export type ConnectionId = (typeof CONNECTIONS)[number]["id"];
/** Parts set on a connection. */
export const LINK_PARTS: string[] = CONNECTIONS.map((c) => c.part);
export const connectionOf = (part: string) => CONNECTIONS.find((c) => c.part === part);

/** Parts that do the app's work. Logs, dashboards and the like need every one of them wired in. */
export const COMPUTE = ["server", "pay", "orders", "worker"];
/** Parts that serve customer requests. */
export const SERVICES = ["server", "pay", "orders"];
/** Parts on the request path, from the customer in. */
const PATH = ["cdn", "waf", "limiter", "lb", "gateway", "server", "pay", "orders"];
/** Parts you can have more than one of. */
export const COUNTABLE = ["server", "pay", "orders", "worker", "replica", "standby", "shard", "lb", "gateway"];

interface Rule {
  /** Needs a link in from at least one of these. */
  from?: string[];
  /** Needs a link out to at least one of these. */
  to?: string[];
  /** Every one of these that's on the canvas has to link in. */
  every?: string[];
}

/** How each part is wired. A link is allowed when either end's rule names the other. */
export const RULES: Record<string, Rule> = {
  dns: { from: [USERS] },
  cdn: { from: [USERS], to: ["waf", "limiter", "lb", "gateway", "server"] },
  failover: { from: ["dns"], to: ["region"] },
  region: { from: ["failover", "dns"] },
  waf: { from: [USERS, "cdn"], to: ["limiter", "lb", "gateway", "server"] },
  limiter: { from: [USERS, "waf", "cdn"], to: ["lb", "gateway", "server"] },
  lb: { from: [USERS, "waf", "limiter", "cdn"], to: ["gateway", "server", "pay", "orders"] },
  gateway: { from: [USERS, "waf", "limiter", "lb", "cdn"], to: ["server", "pay", "orders"] },
  server: { from: [USERS, "waf", "limiter", "lb", "gateway", "cdn"] },
  pay: { from: ["server", "lb", "gateway"], to: ["db", "svcdb"] },
  orders: { from: ["server", "lb", "gateway"], to: ["db", "svcdb"] },
  autoscale: { to: ["server"] },
  warm: { to: ["autoscale"] },
  cache: { from: SERVICES },
  db: { from: SERVICES },
  replica: { from: ["db"] },
  standby: { from: ["db"] },
  shard: { from: ["server", "orders"] },
  svcdb: { from: ["pay", "orders"] },
  queue: { from: SERVICES, to: ["worker"] },
  bus: { from: SERVICES, to: ["worker"] },
  worker: { from: ["queue", "bus"] },
  warehouse: { from: ["db", "replica"] },
  objstore: { from: [...SERVICES, "scheduler", "worker"] },
  scheduler: { from: ["db", "replica"] },
  events: { from: SERVICES },
  backups: { from: ["db"] },
  tls: { to: ["cdn", "waf", "limiter", "lb", "gateway", "server"] },
  secrets: { every: SERVICES },
  mesh: { every: SERVICES },
  logs: { every: COMPUTE },
  metrics: { every: COMPUTE },
  tracing: { every: SERVICES },
  alerts: { from: ["metrics", "logs"] },
  oncall: { from: ["alerts"] },
  status: { from: ["oncall", "alerts"] },
  ci: { to: SERVICES },
};

export const linkId = (from: string, to: string) => `${from}>${to}`;
export const ends = (link: string) => link.split(">") as [string, string];

/** Whether a link from one part to another means anything. */
export function canLink(from: string, to: string): boolean {
  if (from === to) return false;
  const a = RULES[from];
  const b = RULES[to];
  return Boolean(a?.to?.includes(to) || b?.from?.includes(from) || b?.every?.includes(from));
}

const onCanvas = (canvas: Canvas, id: string) => id === USERS || (canvas.counts[id] ?? 0) > 0;

export interface Wiring {
  /** Working copies of each part: placed and wired. */
  alive: Record<string, number>;
  /** Why a placed part does nothing, by part id, in a sentence. */
  loose: Record<string, string>;
  /** Why no request can be served at all, when that's so. */
  broken?: string;
}

const TLS_NEEDS = "it needs something customers connect to, like a load balancer or an app server.";

/** Work out which parts are wired well enough to do their job. Pure. With flow, the reasons speak of the board, not of links. */
export function wire(kit: StoryKit, canvas: Canvas, flow = false): Wiring {
  const has = (id: string) => onCanvas(canvas, id);
  const links = new Set(canvas.links.filter((link) => ends(link).every(has)));
  const linked = (a: string, b: string) => links.has(linkId(a, b));
  const name = (id: string) => (id === USERS ? "Users" : (kit.parts[id]?.name ?? id));

  // The request path: what customers can reach, following links from Users.
  const reached = new Set<string>([USERS]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const link of links) {
      const [a, b] = ends(link);
      if (reached.has(a) && !reached.has(b) && PATH.includes(b)) {
        reached.add(b);
        grew = true;
      }
    }
  }

  const loose: Record<string, string> = {};
  const alive: Record<string, number> = {};
  for (const id of Object.keys(kit.parts)) {
    const count = canvas.counts[id] ?? 0;
    alive[id] = 0;
    if (count <= 0) continue;
    const rule = RULES[id] ?? {};
    let why: string | undefined;
    if (PATH.includes(id) && !reached.has(id)) {
      const sources = (rule.from ?? []).filter(has);
      const front = sources[0] ?? rule.from?.[0];
      why = flow
        ? `no customer traffic reaches it${front ? `: it needs ${name(front)} in front of it` : ""}.`
        : sources.length
          ? `no customer traffic reaches it. Link ${name(sources[0])} → ${name(id)}, and make sure that part is reached too.`
          : `no customer traffic reaches it.`;
    } else if (rule.from && !rule.from.some((source) => has(source) && linked(source, id) && (!PATH.includes(source) || reached.has(source)))) {
      const source = rule.from.find(has) ?? rule.from[0];
      why = flow ? `it needs ${name(source)} to work.` : `nothing sends it anything. Link ${name(source)} → ${name(id)}.`;
    } else if (rule.to && !rule.to.some((target) => has(target) && linked(id, target))) {
      const target = rule.to.find(has) ?? rule.to[0];
      why = flow
        ? id === "tls"
          ? TLS_NEEDS
          : `it needs ${name(target)} behind it.`
        : `it doesn't send anything on. Link ${name(id)} → ${name(target)}.`;
    } else if (rule.every) {
      const missing = rule.every.filter((source) => has(source) && !linked(source, id));
      if (missing.length) why = `${missing.map(name).join(" and ")} ${missing.length > 1 ? "aren't" : "isn't"} linked to it.`;
      else if (!rule.every.some(has)) why = `there's nothing for it to watch yet.`;
    }
    if (id === "tls" && !why) {
      const facing = (rule.to ?? []).filter((target) => linked(id, target) && linked(USERS, target));
      if (!facing.length)
        why = flow
          ? TLS_NEEDS
          : `it has to sit where customers connect. Link it to the part Users link to.`;
    }
    if (why) loose[id] = why;
    else alive[id] = count;
  }

  let broken: string | undefined;
  if (!(alive.dns > 0))
    broken = flow
      ? "Customers type rootcart.shop and get nothing back: you need DNS at the edge to point them at your system."
      : "Customers type rootcart.shop and get nothing back: DNS has to point them at your system. Link Users → DNS.";
  else if (!SERVICES.some((id) => alive[id] > 0))
    broken = flow
      ? "No app server is taking requests, so every request goes nowhere."
      : "There's no path from Users to an app server, so every request goes nowhere.";
  else if (!SERVICES.some((id) => alive[id] > 0 && (linked(id, "db") || linked(id, "shard"))) || !(alive.db > 0))
    broken = "Your app has no database, so it can't save an account or an order.";
  return { alive, loose, broken };
}

/** Where each part sits in a clean build, by row: the request path down the middle, watchers at the bottom. */
const HOME: string[][] = [
  ["dns", USERS, "cdn", "tls"],
  ["waf", "limiter", "failover", "region"],
  ["lb", "gateway", "secrets", "ci"],
  ["server", "pay", "orders", "autoscale"],
  ["cache", "queue", "bus", "worker"],
  ["db", "replica", "standby", "shard"],
  ["backups", "warehouse", "svcdb", "events"],
  ["logs", "metrics", "alerts", "tracing"],
  ["oncall", "status", "mesh", "warm"],
  ["objstore", "scheduler"],
];

/** The cell a part sits in on a clean build. */
export function homeCell(id: string): number {
  for (let row = 0; row < HOME.length; row++) {
    const col = HOME[row].indexOf(id);
    if (col >= 0) return row * COLS + col;
  }
  return -1;
}

/** The first free cell, starting from a part's home. */
export function freeCell(canvas: Canvas, id: string): number {
  const taken = new Set([USERS_CELL, ...Object.values(canvas.cells)]);
  const home = homeCell(id);
  if (home >= 0 && !taken.has(home)) return home;
  for (let cell = 0; cell < COLS * ROWS; cell++) if (!taken.has(cell)) return cell;
  return -1;
}

/** A tidy, correctly wired canvas holding these parts: what a senior engineer would draw. */
export function cleanCanvas(counts: Record<string, number>): Canvas {
  const canvas: Canvas = { cells: {}, counts: {}, owned: {}, links: [] };
  const present = (id: string) => (counts[id] ?? 0) > 0;
  for (const [id, count] of Object.entries(counts)) {
    if (count <= 0) continue;
    canvas.counts[id] = count;
    canvas.cells[id] = freeCell(canvas, id);
  }
  const link = (a: string, b: string) => {
    if ((a === USERS || present(a)) && present(b) && canLink(a, b)) canvas.links.push(linkId(a, b));
  };
  link(USERS, "dns");
  // The front door: customers, then each guard in turn, then the services.
  const chain = ["waf", "limiter", "lb", "gateway"].filter(present);
  const services = SERVICES.filter(present);
  const first = chain[0] ?? "server";
  link(USERS, first);
  chain.forEach((id, i) => link(id, chain[i + 1] ?? ""));
  const last = chain[chain.length - 1];
  if (last) for (const id of services) link(last, id);
  if (!last || !RULES[last].to?.includes("pay")) for (const id of ["pay", "orders"]) link("server", id);
  link(USERS, "cdn");
  link("cdn", first);
  link("tls", first);
  link("tls", "cdn");
  link("dns", "failover");
  link("failover", "region");
  for (const id of services) link(id, present("svcdb") && id !== "server" ? "svcdb" : "db");
  link("server", "cache");
  link("server", "shard");
  link("db", "replica");
  link("db", "standby");
  link("db", "warehouse");
  link("db", "scheduler");
  link("scheduler", "objstore");
  link("server", "objstore");
  link("db", "backups");
  link("server", "queue");
  link("queue", "worker");
  link(present("orders") ? "orders" : "server", "bus");
  link("bus", "worker");
  link("server", "events");
  for (const id of COMPUTE) for (const watcher of ["logs", "metrics"]) link(id, watcher);
  for (const id of services) for (const watcher of ["tracing", "mesh", "secrets"]) link(id, watcher);
  link(present("metrics") ? "metrics" : "logs", "alerts");
  link("alerts", "oncall");
  link(present("oncall") ? "oncall" : "alerts", "status");
  for (const id of services) link("ci", id);
  link("autoscale", "server");
  link("warm", "autoscale");
  return canvas;
}

/** Money spent on this canvas: parts beyond what you owned at the start. */
export function canvasSpend(kit: StoryKit, canvas: Canvas): number {
  const spent = Object.entries(canvas.counts).reduce(
    (sum, [id, count]) => sum + (kit.parts[id]?.cost ?? 0) * Math.max(0, count - (canvas.owned[id] ?? 0)),
    0,
  );
  return Math.max(0, spent - (canvas.credit ?? 0));
}

/** What everything on the canvas costs to run for a month: every part is billed again each level. */
export function hostingBill(kit: StoryKit, counts: Record<string, number>): number {
  return Object.entries(counts).reduce((sum, [id, count]) => sum + (kit.parts[id]?.cost ?? 0) * count, 0);
}

/** Sales rise by at least this much every month, so a growing system always earns more. */
export const SALES_GROWTH = 50;

/**
 * A story level's sales. They pay the bill for the build so far and still leave the level's budget
 * to grow with, and they never rise by less than SALES_GROWTH a month. A lean system keeps the rest.
 */
export function salesFor(kit: StoryKit, levels: readonly { budget: number; start: Record<string, number> }[], index: number): number {
  let sales = 0;
  for (let i = 0; i <= index && i < levels.length; i++) {
    const need = levels[i].budget + hostingBill(kit, levels[i].start);
    sales = i === 0 ? need : Math.max(need, sales + SALES_GROWTH);
  }
  return sales;
}

/** Parts bought this level, as a count by id. */
export function boughtOn(canvas: Canvas): Record<string, number> {
  const bought: Record<string, number> = {};
  for (const [id, count] of Object.entries(canvas.counts)) {
    const extra = count - (canvas.owned[id] ?? 0);
    if (extra > 0) bought[id] = extra;
  }
  return bought;
}


/** Take one copy off, which also stops its bill. The last copy takes its links with it. */
export function unplace(canvas: Canvas, id: string): Canvas {
  const count = canvas.counts[id] ?? 0;
  if (count <= 0) return canvas;
  const owned = canvas.owned[id] ?? 0;
  const less = owned >= count ? { ...canvas.owned, [id]: count - 1 } : canvas.owned;
  if (count > 1) return { ...canvas, counts: { ...canvas.counts, [id]: count - 1 }, owned: less };
  const counts = { ...canvas.counts };
  const cells = { ...canvas.cells };
  const owns = { ...less };
  const rows = { ...canvas.rows };
  delete counts[id];
  delete cells[id];
  delete owns[id];
  delete rows[id];
  return { ...canvas, counts, cells, owned: owns, rows, links: canvas.links.filter((link) => !ends(link).includes(id)) };
}



/** The same canvas, with everything on it now owned: how the next level starts. */
export function carryOver(canvas: Canvas): Canvas {
  return { ...canvas, owned: { ...canvas.counts }, links: [...canvas.links], rows: { ...canvas.rows }, kinds: { ...canvas.kinds }, credit: 0 };
}

/** The part each story design decision belongs to, by socket id. Its gear shows on that part. */
export const SLOT_HOST: Record<string, string> = {
  passwords: "server",
  sessions: "server",
  "photo-cache": "cdn",
  invalidate: "cache",
  search: "server",
  "my-orders": "replica",
  retry: "queue",
  replication: "standby",
  rollout: "ci",
  feed: "warehouse",
  move: "pay",
  auth: "gateway",
  calls: "server",
  notify: "bus",
  spanning: "svcdb",
  who: "mesh",
  "shard-key": "shard",
  scale: "autoscale",
  bot: "server",
  "region-data": "region",
  incident: "oncall",
};

/** Parts sitting in a part of the flow where they can't do their job, with why. */
export function misplaced(canvas: Canvas): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, count] of Object.entries(canvas.counts)) {
    if (count <= 0) continue;
    const row = canvas.rows?.[id] ?? homeRow(id);
    const fits = worksIn(id);
    if (!fits.includes(row)) out[id] = `it does nothing in ${rowLabel(row)}. It belongs in ${fits.map(rowLabel).join(" or ")}.`;
  }
  return out;
}

/** What the board does: parts in the right part of the flow, wired as a senior engineer would. */
export function wireBoard(kit: StoryKit, canvas: Canvas): Wiring {
  const wrong = misplaced(canvas);
  const counts = Object.fromEntries(Object.entries(canvas.counts).filter(([id, n]) => n > 0 && !wrong[id]));
  const wiring = wire(kit, cleanCanvas(counts), true);
  return { ...wiring, loose: { ...wiring.loose, ...wrong } };
}

/** Put a part into a part of the flow, or add a copy where it already is. A kind sets the technology it runs as. */
export function putIn(canvas: Canvas, id: string, row?: string, kind?: string): Canvas {
  const count = canvas.counts[id] ?? 0;
  if (count > 0 && !COUNTABLE.includes(id)) return kind ? setKind(canvas, id, kind) : canvas;
  const at = count > 0 ? (canvas.rows?.[id] ?? homeRow(id)) : (row ?? homeRow(id));
  const next = { ...canvas, counts: { ...canvas.counts, [id]: count + 1 }, rows: { ...canvas.rows, [id]: at } };
  return kind ? setKind(next, id, kind) : next;
}

/** Choose the technology a part runs as. Every copy of it changes. */
export function setKind(canvas: Canvas, id: string, kind: string): Canvas {
  return { ...canvas, kinds: { ...canvas.kinds, [id]: kind } };
}

/** Move a part, every copy of it, to another part of the flow. */
export function moveTo(canvas: Canvas, id: string, row: string): Canvas {
  if (!((canvas.counts[id] ?? 0) > 0)) return canvas;
  return { ...canvas, rows: { ...canvas.rows, [id]: row } };
}

/** The parts in one part of the flow, in the order the kit lists them. Security on a connection isn't in a row. */
export function partsIn(kit: { parts: Record<string, unknown> }, canvas: Canvas, row: string): string[] {
  return Object.keys(kit.parts).filter(
    (id) => !LINK_PARTS.includes(id) && (canvas.counts[id] ?? 0) > 0 && (canvas.rows?.[id] ?? homeRow(id)) === row,
  );
}

/** Turn a connection's security on or off. */
export function secure(canvas: Canvas, connection: ConnectionId, on: boolean): Canvas {
  const part = CONNECTIONS.find((c) => c.id === connection)!.part;
  const has = (canvas.counts[part] ?? 0) > 0;
  if (on === has) return canvas;
  return on ? putIn(canvas, part, homeRow(part)) : unplace(canvas, part);
}

/** A board with these parts, each in its usual place. */
export function boardOf(counts: Record<string, number>): Canvas {
  const canvas = emptyCanvas();
  for (const [id, count] of Object.entries(counts)) {
    if (count <= 0) continue;
    canvas.counts[id] = count;
    canvas.rows![id] = homeRow(id);
  }
  return canvas;
}
