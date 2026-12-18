# Learned Today

**[Play it in your browser →](https://learned-today.vercel.app)** · Free, no sign-up, works on your phone.

![A level on the board: a bot flood overloads two servers, and the run goes down at 0:05](docs/board.svg)

System design, played. In **story mode** you run the tech for Rootcart, a houseplant shop, across 20 levels: it opens as one app on one server and one database, and by the last level it's many services handling production traffic. Each level starts from the build you finished the last one with, the way a real system grows.

You solve each level on a board: drop parts into place, plug a design choice into a socket, and watch traffic flow through it. Every tier shows its live load against its capacity, so you size the build from the numbers instead of guessing. Waves of events hit your build, and a weak design actually falls over. A short quiz at the end locks in what you learned.

## How a level works

1. **Read the problem:** the prompt, the requirements, the traffic mix, the goals (such as "p95 under 200 ms" or "99.9% of events arrive"), your budget in coins and the level's par: what the leanest build that holds costs.
2. **Build on the board:** tap parts from the tray into their tier: DNS failover, CDNs, L4 load balancers or reverse proxies, servers, connection poolers, caches, read replicas, shards, queues, staging, alerts, Kafka, warehouses and more. The tray also offers parts the level doesn't need. Some tiers have a socket where you plug in a design choice, like the database type, the partition key, which network zone gets a public address or where TLS ends. The budget is par plus about 25%, so guessing runs out of money.
3. **Survive the waves:** each level has two or three waves of 30 simulated seconds, such as launch day, a traffic spike, a cache restart, a load balancer dying, a bad deploy or a port scan. Dots flow through the board, each tier shows its numbers ("4,600 / 5,000 req/s · 250 / 300 conns"), and if the build goes down you see when and why ("💥 Down at 0:12", with the cause and why your choice broke). Fix it and run the wave again; the board keeps the numbers from the second it broke.
4. **Pass the quiz:** three questions on the level's ideas. You need two right to clear the level, and you can retake it.

The score is out of 100: 50 for the waves (full marks for holding a wave on the first try, less on later tries), 20 for a lean build (full marks at par, nothing at 30% over) and 30 for the quiz (first attempt). 90 or more earns three stars, 70 or more two, so three stars need a build close to par. **Senior mode** cuts the budget to par plus 10% and hides the hints and clues: a failure shows only the numbers on each tier.

You don't need to know the words going in. Each level lists the terms it uses, every part and socket has a **What is it?** card (what it is, an everyday comparison, and when you'd use it), and if you're stuck, two **clues** read from the level's leanest build: first which tiers need parts, then which parts. The [glossary](src/content/glossary.ts) covers 120 terms, from monoliths, L4 vs L7 and 401 vs 403 to sagas, mTLS, partition keys and incident commanders, and the game shows it all at `/glossary`. The first level of every world is open from the start, so you can begin anywhere; the rest unlock once you clear the one before.

## Story mode

| Chapter | Levels | What grows |
| --- | --- | --- |
| 1. The garage | 1 to 4 | Launch day on a monolith, a viral blog post (load balancer, signed sessions), a CDN, a cache and cache invalidation |
| 2. The first hit | 5 to 8 | Bots and SQL injection, read replicas and read-your-writes, background jobs and idempotent retries, a database failing over |
| 3. The growing team | 9 to 12 | CI and canary releases, a warehouse fed by change data capture, splitting payments out with the strangler pattern, an API gateway |
| 4. Microservices | 13 to 16 | Timeouts and circuit breakers with tracing, an orders service and an event bus, a database per service and sagas, mTLS inside the network |
| 5. A real company | 17 to 20 | Sharding and the shard key, Black Friday autoscaling and a grounded AI support assistant, a second region, and a boss: a whole day in production |

A senior reviewer checks every design before it runs. Security, logs and alerts, and data aren't a later chapter: the first level fails on the spot without HTTPS, logging, alerts and backups, and later levels add a web firewall, dashboards, on-call, tracing, a service mesh and a status page the same way. Each level carries the right design choices forward too, so a canary rollout chosen on level 9 is still how you ship on level 20.

## Practice worlds

Six worlds of five levels each, one topic per world, like interview drills.

| World | Levels | Covers |
| --- | --- | --- |
| 1. Web scale | 5, playable | Link shortener (cache stampede), rate limiter, news feed (database type, connection pooling), photo sharing (reverse proxy for slow clients), and a sneaker-drop boss (DNS failover) |
| 2. DevOps | 5, playable | CI/CD pipeline, canary deploys and schema changes, autoscaling, monitoring, and a Black Friday deploy boss |
| 3. Data engineering | 5, playable | Batch vs streaming, Kafka and partition keys, warehouse and lake, data quality, and a backfill boss |
| 4. MLOps | 5, playable | Feature store, model registry, serving on GPUs with N+1 capacity, drift and retraining, and a holiday model launch boss |
| 5. AI engineering | 5, playable | RAG search and context size, LLM gateway, semantic cache, evals, and a launch-day boss |
| 6. Security | 5, playable | Secrets, edge security (WAF, DMZ and private subnets, TLS and mTLS), HSM and key management, zero trust, and a leaked-key boss |

The story lives in [`src/content/story`](src/content/story), and the practice worlds in [`src/content/worlds`](src/content/worlds).

## The simulation

Three small, pure engines run the waves. They teach the shape of each trade-off, not real numbers: every part has round capacities, so you can reason about a build in your head the way you would at a whiteboard.

- **Story engine** ([`src/game/story.ts`](src/game/story.ts)), for story mode. It follows requests from the edge through the front door to the app servers and any services split out of them, then to the cache, the database and its replicas, and to background workers. It checks the reviewer's must-have parts before anything runs, plays out attacks, crashes, bad deploys, slow services and lost regions on the clock, and fails the run on a breach, on an error rate past the level's goal, on jobs falling behind or on going over budget.
- **Web engine** ([`src/sim/engine.ts`](src/sim/engine.ts)), for World 1. Each second it works out how much traffic reaches every tier: DNS failover stops sending users to a dead load balancer, the CDN takes static files off the servers, an L4 balancer passes 50,000 requests a second and a reverse proxy 10,000 but buffers slow clients, each server opens 50 database connections against a limit of 300 unless a pooler shares them, the cache takes repeat reads off the database (and a restarted cache stampedes it unless misses are coalesced), replicas share reads, shards and the database type add write capacity, and a queue smooths out writes. Load sets latency, and a wave holds if the slowest common request stays under the goal.
- **Flow engine** ([`src/game/flow.ts`](src/game/flow.ts)), for Worlds 2 to 6. It tracks an error budget against an SLO. For DevOps it models gates that stop bad changes, rollouts (all at once, rolling, canary, blue-green), how fast alerts notice a problem and how fast it rolls back, health checks and autoscaling with boot time. For data it models ingest, processing and storage, with a Kafka buffer and partitions, hot keys that pile onto one partition, lag and freshness, warehouse load from queries, what happens to bad rows, and backfills. For MLOps it covers models that give wrong answers without raising errors (only a quality monitor sees them), model versions and rollback, shadow releases, GPU batching, and drift with retraining. For AI engineering it adds hybrid retrieval, provider failover, a semantic cache that answers repeat questions without calling the model, and evals before and after a change ships. For security, attacks arrive on the clock (injections, phishing, port scans, sniffing inside the network), and one that no part or design choice stops is a breach that ends the run; a web firewall also drops bot floods.

Socket choices change the model directly: a hashed ID doubles writes, a canary limits a bad deploy to a few users, dropping bad rows loses data, a backfill on the live path starves fresh data.

The tests check every level: the leanest build costs exactly par and holds every wave, every part in it is needed, and only the right socket choice holds. Budgets were set below the cheapest build that gets past a wrong choice by buying extra parts.

## Writing a level

A level is a typed object in [`src/content/worlds`](src/content/worlds), checked against [`src/game/level.ts`](src/game/level.ts):

- **prompt**, **brief**, **facts**, **budget** and **par:** what you're asked to build, the scenario in a line, the requirements, the coins to spend and what the leanest build costs.
- **spec**, **start** and **palette:** the traffic or data the engine runs, the parts already on the board, and the parts you can buy.
- **slots:** the sockets, each with its options, their cost, why each one holds or breaks, and the effect it has on the engine.
- **waves:** each wave's title, brief and events, and which sockets it opens.
- **quiz** and **takeaway:** three questions with one right answer each, and the line to remember.

Add the level's leanest build to [`par-builds.ts`](src/content/worlds/par-builds.ts), and the tests check it costs par and can be beaten only the right way; the clues read it too. If the level uses a word the glossary doesn't have, add the term, and the tests check every part on the board is explained. The problems are classic interview topics; the content is written for this game.

## Stack

- Next.js (App Router) with TypeScript and Tailwind, installable on a phone as a web app
- Vercel for hosting, with a preview deploy for every pull request
- Progress saved in the browser, with a backup code to move it between devices (no account needed)
- Vitest and GitHub Actions: lint, typecheck, tests and build on every pull request

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. To try it on your phone, open the deployed site and choose **Add to Home Screen**.

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Roadmap

- [x] App shell, phone install, CI
- [x] Saved progress: run history, a daily streak, stars and a backup code
- [x] Redesign as a build-and-survive architecture game, with the simulation engine
- [x] World 1: Web scale, five levels with a boss
- [x] Play on the board: parts, sockets and waves, with the quiz at the end
- [x] World 2: DevOps
- [x] World 3: Data engineering
- [x] World 4: MLOps
- [x] World 5: AI engineering
- [x] World 6: Security
- [x] Harder: real infrastructure parts, live numbers on every tier, par and lean-build stars, Senior mode
- [x] Story mode: one company over 20 levels, from a monolith to many services, with security, logs and data from level 1

## License

MIT
