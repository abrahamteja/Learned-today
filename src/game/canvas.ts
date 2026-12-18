import type { StoryKit } from "./story";

// Story mode's open canvas. You place every part on a grid yourself and draw the links between
// them. A part only works when it's wired the way it would be in a real system: a load balancer
// needs traffic coming in and servers to send it to, logs need every server writing to them,
// backups need the database copying into them. Anything left unwired sits there doing nothing.

/** The customers. Always on the canvas, and every request starts here. */
export const USERS = "users";

export const COLS = 4;
export const ROWS = 9;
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
}

export const emptyCanvas = (): Canvas => ({ cells: {}, counts: {}, owned: {}, links: [] });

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

/** Work out which parts are wired well enough to do their job. Pure. */
export function wire(kit: StoryKit, canvas: Canvas): Wiring {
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
      why = sources.length
        ? `no customer traffic reaches it. Link ${name(sources[0])} → ${name(id)}, and make sure that part is reached too.`
        : `no customer traffic reaches it.`;
    } else if (rule.from && !rule.from.some((source) => has(source) && linked(source, id) && (!PATH.includes(source) || reached.has(source)))) {
      const source = rule.from.find(has) ?? rule.from[0];
      why = `nothing sends it anything. Link ${name(source)} → ${name(id)}.`;
    } else if (rule.to && !rule.to.some((target) => has(target) && linked(id, target))) {
      const target = rule.to.find(has) ?? rule.to[0];
      why = `it doesn't send anything on. Link ${name(id)} → ${name(target)}.`;
    } else if (rule.every) {
      const missing = rule.every.filter((source) => has(source) && !linked(source, id));
      if (missing.length) why = `${missing.map(name).join(" and ")} ${missing.length > 1 ? "aren't" : "isn't"} linked to it.`;
      else if (!rule.every.some(has)) why = `there's nothing for it to watch yet.`;
    }
    if (id === "tls" && !why) {
      const facing = (rule.to ?? []).filter((target) => linked(id, target) && linked(USERS, target));
      if (!facing.length) why = `it has to sit where customers connect. Link it to the part Users link to.`;
    }
    if (why) loose[id] = why;
    else alive[id] = count;
  }

  let broken: string | undefined;
  if (!(alive.dns > 0)) broken = "Customers type rootcart.shop and get nothing back: DNS has to point them at your system. Link Users → DNS.";
  else if (!SERVICES.some((id) => alive[id] > 0))
    broken = "There's no path from Users to an app server, so every request goes nowhere.";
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
  return Object.entries(canvas.counts).reduce(
    (sum, [id, count]) => sum + (kit.parts[id]?.cost ?? 0) * Math.max(0, count - (canvas.owned[id] ?? 0)),
    0,
  );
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

/** Put a part on the canvas, or add a copy if it's already there. */
export function place(canvas: Canvas, id: string, cell?: number): Canvas {
  const count = canvas.counts[id] ?? 0;
  if (count > 0 && !COUNTABLE.includes(id)) return canvas;
  const at = count > 0 ? canvas.cells[id] : (cell ?? freeCell(canvas, id));
  if (at < 0) return canvas;
  return { ...canvas, counts: { ...canvas.counts, [id]: count + 1 }, cells: { ...canvas.cells, [id]: at } };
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
  delete counts[id];
  delete cells[id];
  delete owns[id];
  return { ...canvas, counts, cells, owned: owns, links: canvas.links.filter((link) => !ends(link).includes(id)) };
}

/** Move a part to an empty cell. */
export function move(canvas: Canvas, id: string, cell: number): Canvas {
  const taken = new Set([USERS_CELL, ...Object.values(canvas.cells)]);
  if (taken.has(cell) || cell < 0 || cell >= COLS * ROWS) return canvas;
  return { ...canvas, cells: { ...canvas.cells, [id]: cell } };
}

/** Add a link, or take it away if it's already there. */
export function toggleLink(canvas: Canvas, from: string, to: string): Canvas {
  const id = linkId(from, to);
  if (canvas.links.includes(id)) return { ...canvas, links: canvas.links.filter((link) => link !== id) };
  if (!canLink(from, to)) return canvas;
  return { ...canvas, links: [...canvas.links, id] };
}

/** The same canvas, with everything on it now owned: how the next level starts. */
export function carryOver(canvas: Canvas): Canvas {
  return { ...canvas, owned: { ...canvas.counts }, links: [...canvas.links] };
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
