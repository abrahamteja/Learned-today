# Learned Today

System design, played. Each level gives you a product, its traffic and a budget. You build the architecture from real parts (load balancers, servers, caches, CDNs, read replicas, queues), run 30 seconds of simulated traffic and watch it hold or fall over. Then a surprise hits, like a server crash or a traffic spike, and an interviewer asks the follow-up question you'd get in a real system design interview. It plays like a level-based game, from a single server up to a boss fight.

## How a level works

1. **Build:** buy parts from the tray within the budget. Some levels start you with parts already in place.
2. **Run traffic:** the simulation plays second by second. Each tier of the board lights up green, amber or red as it fills. If something breaks, you see when and why ("Servers overloaded: 2,500 requests a second for 2,000 of capacity") and can fix your build and try again.
3. **Survive the surprise:** every level has one, such as a crashed server, a failed replica or a flash sale.
4. **Answer the interviewer:** one question about what you just built. Every answer explains why it's right or wrong, and the level ends with one line to remember.

Stars: one for holding, one for staying under budget, one for the right answer. A level unlocks once you have a star on the one before it.

## Worlds

| World | Levels | Covers |
| --- | --- | --- |
| 1. Web scale | 5, playable | Load balancing and health checks, caching and stale data, CDNs, read replicas and replication lag, queues and idempotency |
| 2. DevOps | Coming | CI/CD, canary deploys, autoscaling, monitoring |
| 3. Data engineering | Coming | Batch vs streaming, Kafka, warehouse and lake, Airflow |
| 4. MLOps | Coming | Feature store, training pipeline, model registry, serving |
| 5. AI engineering | Coming | Vector database, LLM gateway, semantic cache, evals |
| 6. Security | Coming | HSM and key management, secrets, web firewall, zero trust |

The level content lives in [`src/content/worlds`](src/content/worlds). The other worlds list their topics in the app as "coming soon".

## The simulation

[`src/sim/engine.ts`](src/sim/engine.ts) is a small, pure model of a web system. A build is a count of each part. Each second it works out how much traffic reaches every tier: the CDN takes static files off the servers, the cache takes repeat reads off the database, replicas share reads and a queue smooths out writes. Load on each tier sets its latency, and a level passes if the slowest common request stays under the speed goal for 95% of the run.

It is meant to teach the shape of each trade-off, not to predict real numbers. Every part has round capacities (a server handles 1,000 requests a second), so you can reason about a build in your head the way you would at a whiteboard.

The tests check every level both ways: the intended build passes on budget, and a build missing the key idea fails.

## Writing a level

A level is a typed object in [`src/content/worlds`](src/content/worlds), checked against [`src/sim/level.ts`](src/sim/level.ts):

- **brief** and **teaches:** the story and the idea it practices.
- **traffic:** requests a second, the share that is static files, the share that is reads, the cache hit rate and network distance.
- **goal:** the speed target (p95 latency) and the budget.
- **start** and **palette:** the parts already in place and the parts you can buy.
- **events:** the surprise, a spike or a part that fails at a given second.
- **question** and **takeaway:** the interviewer's follow-up, with exactly one right answer, and the line to remember.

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
- [ ] World 2: DevOps
- [ ] World 3: Data engineering
- [ ] World 4: MLOps
- [ ] World 5: AI engineering
- [ ] World 6: Security

## License

MIT
