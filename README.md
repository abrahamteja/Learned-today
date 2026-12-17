# Learned Today

System design, played. Every level is a classic system design interview problem, like a link shortener, a rate limiter or a news feed, played in the same five stages a real interview follows. Your numbers and choices feed a traffic simulation, so a weak design actually falls over.

## How a level works

1. **Clarify:** the interviewer gives you the prompt. Pick the questions worth asking from a list; good ones reveal the scale and behavior, weak ones waste a turn. Then you get the requirements.
2. **Estimate:** back-of-the-envelope math, such as peak requests a second, storage a year, or how long a short code must be. Every answer shows the working.
3. **Design:** buy parts within the budget (load balancers, servers, caches, CDNs, read replicas, queues, rate limiters) and run 30 seconds of traffic. Each tier lights up green, amber or red as it fills. If something breaks, you see when and why ("The database can't keep up with reads: 4,554 a second for 1,954") and fix it.
4. **Deep dive:** a twist hits, like a bulk import, a celebrity post or a replica falling behind, and you choose how the design handles it. Each choice changes the simulation: a hashed ID doubles writes, a shared counter becomes a hot row, reading from any replica shows stale data. You can add parts and try again.
5. **Wrap-up:** one follow-up question, then a scorecard.

The scorecard is out of 100: clarify 15, estimate 20, design 25 (holding up, and staying on budget), deep dive 25 (most for the right approach on the first try) and wrap-up 15. 90 or more earns three stars, 70 or more two. A level unlocks once you finish the one before it.

## Worlds

| World | Levels | Covers |
| --- | --- | --- |
| 1. Web scale | 5, playable | Link shortener, rate limiter, news feed, photo sharing, and a sneaker-drop boss |
| 2. DevOps | Coming | CI/CD, canary deploys, autoscaling, monitoring |
| 3. Data engineering | Coming | Batch vs streaming, Kafka, warehouse and lake, Airflow |
| 4. MLOps | Coming | Feature store, training pipeline, model registry, serving |
| 5. AI engineering | Coming | Vector database, LLM gateway, semantic cache, evals |
| 6. Security | Coming | HSM and key management, secrets, web firewall, zero trust |

The level content lives in [`src/content/worlds`](src/content/worlds). The other worlds list their topics in the app as "coming soon".

## The simulation

[`src/sim/engine.ts`](src/sim/engine.ts) is a small, pure model of a web system. A build is a count of each part. Each second it works out how much traffic reaches every tier: the CDN takes static files off the servers, the cache takes repeat reads off the database, replicas share reads and a queue smooths out writes. Load on each tier sets its latency, and a level passes if the slowest common request stays under the speed goal for 95% of the run.

It is meant to teach the shape of each trade-off, not to predict real numbers. Every part has round capacities (a server handles 1,000 requests a second), so you can reason about a build in your head the way you would at a whiteboard.

Design decisions in the deep dive change the model directly: extra writes per request, a cap on one locked row, a lower cache hit rate, reads forced to the primary, or a correctness flaw such as overselling.

The tests check every level both ways: the intended build passes on budget and a build missing the key idea fails, and in the deep dive only the right approach holds.

## Writing a level

A level is a typed object in [`src/content/worlds`](src/content/worlds), checked against [`src/sim/level.ts`](src/sim/level.ts):

- **prompt** and **brief:** what the interviewer asks, and the scenario in a line.
- **clarify:** the questions to choose from, each with the interviewer's answer, whether it's worth asking and why. Exactly `pick` of them are.
- **facts** and **estimates:** the requirements, and the estimation questions with the working.
- **traffic**, **goal**, **start**, **palette** and **events:** the design run.
- **deepDive:** the twist's story and events, and the approaches to choose from, each with a `mod` that changes the simulation.
- **question** and **takeaway:** the follow-up and the line to remember.

The problems are classic interview topics; the content is written for this game.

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
