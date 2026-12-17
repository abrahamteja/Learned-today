import type { FlowLevel } from "@/game/level";
import { cacheSlot, contextSlot, evalsSlot, failoverSlot, retrievalSlot } from "./ai-slots";

// World 5: AI engineering. Build apps on top of model providers: find the right context, survive
// provider outages, cut calls with a cache, and catch quality drops before users do.

const base = { engine: "flow" as const, world: 5 };

const madeUp = "The bot can't find the right docs, so it makes up {pct} of its answers.";

export const world5: FlowLevel[] = [
  {
    ...base,
    id: "5-1",
    number: 1,
    title: "RAG search",
    prompt: "Design a support bot that answers questions from a 3,000-page product manual.",
    brief: "The model doesn't know your manual. Find the right pages and put them in the prompt.",
    teaches: "Retrieval-augmented generation, hybrid search, context size and token limits",
    facts: [
      "2,500 questions a second at peak",
      "An endpoint's rate limit is 1,000 requests a second",
      "The manual is about 2 million tokens",
      "Users ask in their own words, and also paste exact error codes",
      "Users notice made-up answers after about 10 seconds",
    ],
    spec: { kit: "ai", rate: 2500, sloPct: 99 },
    budget: 230,
    par: 180,
    start: { gateway: 1, llm: 2 },
    palette: ["llm", "evals", "rollback"],
    slots: [retrievalSlot, contextSlot],
    waves: [
      {
        title: "In their own words",
        brief: "From 6 seconds, users describe their problem in words the manual never uses.",
        opens: ["retrieval"],
        events: [
          { at: 6, kind: "change", tags: ["paraphrase"], errorRate: 0.4, silent: true, note: madeUp, label: "\"My screen goes black when I plug it in\" (the manual says \"display signal lost\")." },
        ],
      },
      {
        title: "Error codes",
        brief: "At 6 seconds, users start pasting exact error codes like E-4012.",
        events: [
          { at: 6, kind: "change", tags: ["exact"], errorRate: 0.4, silent: true, note: madeUp, label: "\"What does E-4012 mean?\"" },
        ],
      },
      {
        title: "Two questions in one",
        brief: "From 6 seconds, users ask about two features at once. Decide how much context each prompt gets.",
        opens: ["context"],
        events: [{ at: 6, kind: "change", tags: ["multi"], errorRate: 0, label: "\"Can I pair the remote and also turn off auto-update?\"" }],
      },
    ],
    quiz: [
      {
        prompt: "The manual is 3,000 pages of about 700 tokens each, cut into 500-token chunks. About how many chunks?",
        options: [{ text: "About 400" }, { text: "About 4,000", correct: true }, { text: "About 40,000" }, { text: "About 1 million" }],
        why: "3,000 × 700 is 2.1 million tokens. Divided by 500, that's about 4,200 chunks to embed and index.",
      },
      {
        prompt: "Why rerank after retrieving?",
        options: [
          { text: "A slower, sharper model reorders the top results so the best few go in the prompt", correct: true },
          { text: "It makes the index smaller" },
          { text: "It removes the need for embeddings" },
        ],
        why: "Search is fast but rough. Reranking the top 50 with a better model keeps the prompt short and relevant.",
      },
      {
        prompt: "What does RAG fix that a bigger model doesn't?",
        options: [
          { text: "Answers grounded in your own, current documents", correct: true },
          { text: "Faster answers" },
          { text: "Better math" },
        ],
        why: "No model was trained on your private, changing docs. Retrieval puts the right pages in front of it at answer time.",
      },
    ],
    takeaway: "Retrieve, then generate: hybrid search finds both meanings and exact terms, and a reranker picks the best chunks.",
  },
  {
    ...base,
    id: "5-2",
    number: 2,
    title: "LLM gateway",
    prompt: "Design how a writing app calls its model provider, so one outage doesn't take it down.",
    brief: "Providers go down and rate-limit you. Route around them.",
    teaches: "LLM gateways, rate limits, failover",
    facts: [
      "1,800 requests a second",
      "Each endpoint's rate limit is 1,000 requests a second",
      "You start with one provider account",
      "Providers have outages a few times a year",
    ],
    spec: { kit: "ai", rate: 1800, sloPct: 99 },
    budget: 280,
    par: 220,
    start: { gateway: 1, llm: 1 },
    palette: ["llm"],
    slots: [failoverSlot],
    waves: [
      {
        title: "Provider outage",
        brief: "One of your endpoints goes down at 8 seconds and stays down.",
        opens: ["failover"],
        events: [{ at: 8, kind: "kill", part: "llm", label: "A provider is down!" }],
      },
      {
        title: "The newsletter",
        brief: "At 6 seconds a newsletter goes out, and traffic grows by 60%.",
        events: [{ at: 6, kind: "spike", factor: 1.6, ramp: 2, label: "A newsletter just sent everyone to the app." }],
      },
    ],
    quiz: [
      {
        prompt: "1,800 requests a second, each about 1,500 tokens. About how many tokens a minute?",
        options: [{ text: "About 2.7 million" }, { text: "About 16 million" }, { text: "About 160 million", correct: true }, { text: "About 1.6 billion" }],
        why: "1,800 × 1,500 is 2.7 million tokens a second, and × 60 is about 160 million a minute. Provider limits are set in tokens a minute.",
      },
      {
        prompt: "Why put a gateway in front of model providers?",
        options: [
          { text: "One place for keys, rate limits, failover and cost logs", correct: true },
          { text: "It makes the model's answers better" },
          { text: "It replaces the provider" },
        ],
        why: "Every team calls models through one door, so you can switch providers, enforce budgets and see who spends what.",
      },
      {
        prompt: "A provider answers 429 Too Many Requests. What happened?",
        options: [
          { text: "You hit your rate limit, so back off or send it elsewhere", correct: true },
          { text: "The model gave a wrong answer" },
          { text: "Your API key was stolen" },
        ],
        why: "429 means slow down. Retry with backoff, or let the gateway route to another endpoint with room.",
      },
    ],
    takeaway: "Call models through a gateway with health checks and spare endpoints, so an outage or a rate limit moves traffic instead of failing it.",
  },
  {
    ...base,
    id: "5-3",
    number: 3,
    title: "Semantic cache",
    prompt: "A shopping assistant gets the same questions all day. Cut the model calls.",
    brief: "Most questions are repeats in different words. Answer them without calling the model.",
    teaches: "Caching LLM answers, embeddings, expiry",
    facts: [
      "3,000 questions a second, up to 6,000 at peak",
      "An endpoint's rate limit is 1,000 requests a second",
      "About half the questions mean the same as one asked in the last hour",
      "Some answers change, like order status",
    ],
    spec: { kit: "ai", rate: 3000, sloPct: 99 },
    budget: 200,
    par: 160,
    start: { gateway: 1, llm: 2 },
    palette: ["llm"],
    slots: [cacheSlot],
    waves: [
      {
        title: "Launch questions",
        brief: "A product launch at 5 seconds brings 50% more questions, most of them alike.",
        opens: ["cache"],
        events: [{ at: 5, kind: "spike", factor: 1.5, ramp: 2, label: "A product launch brings a wave of the same questions." }],
      },
      {
        title: "Where's my order?",
        brief: "A shipping delay at 6 seconds doubles the questions.",
        events: [{ at: 6, kind: "spike", factor: 2, ramp: 2, label: "A shipping delay makes everyone ask where their order is." }],
      },
    ],
    quiz: [
      {
        prompt: "6,000 questions a second, half hit the cache, and a model call costs $0.002. About how much does the cache save an hour?",
        options: [{ text: "About $360" }, { text: "About $2,160" }, { text: "About $21,600", correct: true }, { text: "About $216,000" }],
        why: "3,000 calls a second saved × $0.002 is $6 a second, and × 3,600 is $21,600 an hour.",
      },
      {
        prompt: "What does a semantic cache compare?",
        options: [
          { text: "What the question means, by the distance between embeddings", correct: true },
          { text: "The exact text of the question" },
          { text: "The user's ID" },
        ],
        why: "\"Where is my order\" and \"has my package shipped\" land close together as embeddings, so they share one answer.",
      },
      {
        prompt: "Which answers should expire fast or skip the cache?",
        options: [
          { text: "Answers about things that change, like order status", correct: true },
          { text: "Answers to the return policy" },
          { text: "Greetings" },
        ],
        why: "A cache is only as good as its freshness. Keep answers that change short-lived, or out of the cache.",
      },
    ],
    takeaway: "A semantic cache answers repeat questions by meaning, cutting calls and cost. Expire answers before they go stale.",
  },
  {
    ...base,
    id: "5-4",
    number: 4,
    title: "Evals",
    prompt: "Design how a legal research assistant ships prompt and data changes without getting worse.",
    brief: "A worse answer raises no error. Measure quality before and after you ship.",
    teaches: "Golden sets, online evals, rollback",
    facts: [
      "2,000 questions a second",
      "A prompt change ships through CI",
      "The docs index is rebuilt by a separate data job, not CI",
      "Users notice wrong answers after about 10 seconds",
      "Goal: 98% of answers right",
    ],
    spec: { kit: "ai", rate: 2000, sloPct: 98 },
    budget: 180,
    par: 140,
    start: { gateway: 1, llm: 2 },
    palette: ["evals", "rollback"],
    slots: [evalsSlot],
    waves: [
      {
        title: "A prompt tweak",
        brief: "At 6 seconds a new prompt ships. It reads better, but it gets more answers wrong.",
        opens: ["evals"],
        events: [
          { at: 6, kind: "change", tags: ["regression"], errorRate: 0.4, silent: true, note: "The new prompt gets {pct} of answers wrong, and nobody has noticed yet.", label: "A new prompt is shipping." },
        ],
      },
      {
        title: "A bad re-index",
        brief: "At 6 seconds the data job rebuilds the docs index with a chunking bug. CI never sees it.",
        events: [
          { at: 6, kind: "change", tags: ["index"], errorRate: 0.2, silent: true, note: "The broken index makes {pct} of answers wrong, and nobody has switched back yet.", label: "The docs index was rebuilt with a chunking bug." },
        ],
      },
    ],
    quiz: [
      {
        prompt: "A golden set has 500 questions. A new prompt drops the score from 92% to 85%. How many more answers are wrong?",
        options: [{ text: "7" }, { text: "35", correct: true }, { text: "70" }, { text: "350" }],
        why: "7 points of 500 is 35 answers. A clear drop like that should block the change.",
      },
      {
        prompt: "What's the difference between offline and online evals?",
        options: [
          { text: "Offline grades a fixed set before shipping; online scores samples of live traffic", correct: true },
          { text: "Offline runs without internet" },
          { text: "Online evals are only for chatbots" },
        ],
        why: "Offline evals stop bad changes you ship. Online evals catch what changes underneath you, like data or the provider's model.",
      },
      {
        prompt: "Why not let the model grade its own answers?",
        options: [
          { text: "It tends to approve its own mistakes", correct: true },
          { text: "It's too slow" },
          { text: "Models can't read their own output" },
        ],
        why: "Use a separate judge, checked against human grades, plus known right answers where you have them.",
      },
    ],
    takeaway: "Grade every prompt change on a golden set before it ships, and watch live answers with online evals and automatic rollback.",
  },
  {
    ...base,
    id: "5-5",
    number: 5,
    title: "Launch day",
    boss: true,
    prompt: "Launch an AI help desk for a big software company, live on stage at its conference.",
    brief: "Traffic doubles, a provider fails, and a bad re-index ships. Keep 98% of answers right.",
    teaches: "Everything at once: retrieval, caching, failover and evals",
    facts: [
      "1,800 questions a second, doubling over 3 seconds",
      "An endpoint's rate limit is 1,000 requests a second",
      "About half the questions repeat",
      "Users ask in their own words and with exact codes",
      "Goal: 98% of answers right",
    ],
    spec: { kit: "ai", rate: 1800, sloPct: 98 },
    budget: 500,
    par: 400,
    start: { gateway: 1, llm: 2 },
    palette: ["llm", "evals", "rollback"],
    slots: [retrievalSlot, cacheSlot, failoverSlot, evalsSlot],
    waves: [
      {
        title: "The keynote",
        brief: "The demo ends at 4 seconds and traffic doubles. Users start asking in their own words at 10.",
        opens: ["retrieval", "cache"],
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 3, label: "The keynote demo just ended!" },
          { at: 10, kind: "change", tags: ["paraphrase"], errorRate: 0.4, silent: true, note: madeUp, label: "Users are asking in their own words." },
        ],
      },
      {
        title: "Provider down",
        brief: "At the peak, a provider goes down at 8 seconds. Error codes pour in at 14.",
        opens: ["failover"],
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 3, label: "Traffic is doubling again." },
          { at: 8, kind: "kill", part: "llm", label: "A provider is down!" },
          { at: 14, kind: "change", tags: ["exact"], errorRate: 0.4, silent: true, note: madeUp, label: "Users are pasting error codes." },
        ],
      },
      {
        title: "Late-night fixes",
        brief: "A prompt fix ships at 6 seconds, and a docs re-index with a bug lands at 14.",
        opens: ["evals"],
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 3, label: "Traffic is doubling again." },
          { at: 6, kind: "change", tags: ["regression"], errorRate: 0.4, silent: true, note: "The new prompt gets {pct} of answers wrong, and nobody has noticed yet.", label: "A prompt fix is shipping." },
          { at: 14, kind: "change", tags: ["index"], errorRate: 0.2, silent: true, note: "The broken index makes {pct} of answers wrong, and nobody has switched back yet.", label: "The docs index was rebuilt with a bug." },
        ],
      },
    ],
    quiz: [
      {
        prompt: "Peak is 3,600 questions a second, half hit the cache, an endpoint takes 1,000, and one can go down. How many endpoints?",
        options: [{ text: "2" }, { text: "3", correct: true }, { text: "4" }, { text: "6" }],
        why: "1,800 calls a second reach the providers, which needs 2 endpoints. One spare for an outage makes 3.",
      },
      {
        prompt: "The token bill doubled overnight. Where do you look first?",
        options: [
          { text: "The gateway's token logs, by feature and user", correct: true },
          { text: "The model's weights" },
          { text: "The size of the vector index" },
        ],
        why: "When every call goes through one gateway, you can see which feature, prompt or user started burning tokens.",
      },
      {
        prompt: "What catches a bad re-index that CI never sees?",
        options: [
          { text: "Online evals with automatic rollback", correct: true },
          { text: "A golden set on prompt changes" },
          { text: "A bigger model" },
        ],
        why: "The re-index ships outside CI, so only live quality checks see it, and rollback keeps the damage to seconds.",
      },
    ],
    takeaway: "On launch day, ground answers with hybrid search, cache repeats, keep a spare provider, and test quality before and after you ship.",
  },
];
