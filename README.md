# Learned Today

A phone-first game that teaches software infrastructure, ML and AI, and security by putting you on call. An alert fires, you read real logs, metrics and command output, stop the damage, then name the root cause and what would prevent it. Every clue and every move explains itself, so you learn how experienced engineers think, not just which button to press. Levels run from novice to expert.

## Zones

| Zone | Novice | Expert |
| --- | --- | --- |
| Infrastructure | A full disk, a memory leak, a bad deploy | Cascading failures, a region outage |
| ML and AI | Stale features, bad labels, slow inference | Eval regressions, GPU scheduling |
| Security | A leaked key, a public bucket, brute-force logins | Prompt injection, a supply chain attack |

The full level map lives in [`src/content/zones.ts`](src/content/zones.ts). Levels marked `planned` show as "Soon" in the app, so the map is also the roadmap.

## How a level works

1. **Alert:** the pager fires with a symptom, like checkout latency at 4 seconds, and a short briefing on the system.
2. **Investigate:** open real output: logs, metrics, config files and terminal commands such as `df`, `kubectl describe` or `EXPLAIN ANALYZE`. Each clue costs simulated minutes while health drains. After reading one, **What does this tell me?** explains how an experienced engineer reads it. Some clues are red herrings.
3. **Act:** choose what to do. Labels don't give the answer away. Every action says what happened and why. Some fixes take more than one step, and some steps go wrong if you do them in the wrong order.
4. **Root cause:** once the incident is over, pick what actually broke. Every answer explains why it's right or wrong.
5. **Prevention:** pick the follow-ups a good team would ship.
6. **Debrief:** score, what broke, a review of your moves, the ideas behind the incident and the commands worth knowing.

A run scores out of 100: 30 for fixing it, up to 20 for speed against par, up to 10 for avoiding wrong moves (minus 5 for each), 25 for the right root cause and up to 15 for prevention. Fixing it without understanding it can't reach three stars. Best scores are kept in the browser until sign-in arrives.

## Writing a level

A level is a JSON file in [`src/content/levels`](src/content/levels), checked against the schema in [`src/engine/level.ts`](src/engine/level.ts):

- **alert** and **briefing:** what the pager says, and what the system looks like on a normal day.
- **clues:** what the player can read. Each has the `lines` of output, an optional real `command` that produces it, its cost in `minutes`, and an `insight` on how to read it.
- **actions:** what the player can do. Each `fixes`, `helps`, does `nothing` or `harms`, moves system health, and has `feedback` (what happened) and `why` (the idea behind it). An action can list `needs`, other actions that must come first, with an `otherwise` effect for when it's done too early.
- **resolvedWhen:** fixes that take several actions, in any order, such as cutting off a slow dependency and stopping retries.
- **startingHealth**, **healthLossPerMinute** and **parMinutes:** how long the player has, and how fast a good on-call engineer would fix it.
- **diagnosis:** the root-cause question. Exactly one answer is correct, and every answer has a `why`.
- **prevention:** pick `pick` answers; that many are correct.
- **rootCause**, **concepts**, **commands** and **lesson:** the debrief. `rootCause.keyPoints` will be used to grade free-text answers.

The engine in [`src/engine/incident.ts`](src/engine/incident.ts) is pure functions over plain data: `startIncident`, `readClue`, `takeAction`, `answerDiagnosis`, `answerPrevention` and `scoreIncident`. A broken level file fails the tests and the build, and the tests also check that every level can be won after reading every clue.

## Stack

- Next.js (App Router) with TypeScript and Tailwind, installable on a phone as a web app
- Vercel for hosting, with a preview deploy for every pull request
- Supabase for sign-in and saved progress (coming)
- Claude for grading root-cause write-ups with structured output (coming)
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

- [x] Day 1: app shell, phone install, zone map, CI
- [x] Day 2: level format and incident engine, with tests
- [x] Day 3: the incident screen
- [x] Day 4: three playable novice infrastructure levels
- [x] Teaching pass: clue explanations, reasons for every action, root-cause and prevention questions, a debrief, and all eight Infrastructure levels from novice to expert
- [x] Day 5: saved progress: run history, a daily streak, stars, a progress page, and a backup code to move progress between devices (no account needed)
- [ ] Day 6: Claude-graded root causes
- [ ] Day 7: polish from real play, screenshots

## License

MIT
