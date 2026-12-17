import type { FlowEffect, FlowMod } from "@/game/flow";
import type { Slot } from "@/game/types";

type FlowSlot = Slot<FlowMod, FlowEffect>;

export const retrievalSlot: FlowSlot = {
  id: "retrieval",
  label: "Retrieval",
  tier: "context",
  question: "How does the bot find the right part of the docs?",
  options: [
    {
      id: "paste",
      name: "Paste the whole manual",
      icon: "📚",
      cost: 0,
      blurb: "Put all 3,000 pages in every prompt",
      why: "3,000 pages is about 2 million tokens, far past the context window, and every request would pay for all of it.",
      mod: { flaw: "The manual is about 2 million tokens, far past the model's context window, so requests fail." },
    },
    {
      id: "keyword",
      name: "Keyword search",
      icon: "🔤",
      cost: 20,
      blurb: "Find chunks that share words with the question (BM25)",
      why: "It finds exact terms like error codes, but misses questions asked in other words.",
      effect: { gate: ["exact"], stops: "Keyword search matched the exact error code in the docs." },
    },
    {
      id: "vector",
      name: "Vector search",
      icon: "🧭",
      cost: 60,
      blurb: "Embed chunks and questions, and find the nearest meanings",
      why: "It finds meaning, but codes like E-4012 and E-4021 look alike as vectors, so exact lookups miss.",
      effect: { gate: ["paraphrase"], stops: "Vector search found the right chunk even though the words differed." },
    },
    {
      id: "hybrid",
      name: "Hybrid search",
      icon: "🔀",
      cost: 80,
      blurb: "Run both searches, merge the results, and rerank the top ones",
      correct: true,
      why: "Vectors catch questions asked in other words and keywords catch exact codes. A reranker puts the best chunks first.",
      effect: {
        gate: ["paraphrase", "exact"],
        stops: {
          paraphrase: "Hybrid search found the right chunk even though the words differed.",
          exact: "Hybrid search matched the exact error code in the docs.",
        },
      },
    },
  ],
};

export const failoverSlot: FlowSlot = {
  id: "failover",
  label: "Provider outage",
  tier: "entry",
  question: "What does the gateway do when a provider fails?",
  options: [
    {
      id: "retry",
      name: "Retry the provider",
      icon: "🔁",
      cost: 0,
      blurb: "Wait and try again, up to 3 times",
      why: "The provider is down, so retries only make users wait longer for an error.",
    },
    {
      id: "failover",
      name: "Fail over",
      icon: "🛟",
      cost: 20,
      blurb: "Health-check each provider and route around one that's down",
      correct: true,
      why: "The gateway sees the outage and sends traffic to the endpoints that still work, as long as they have room.",
      effect: { healthChecks: true },
    },
    {
      id: "hedge",
      name: "Call two at once",
      icon: "👯",
      cost: 0,
      blurb: "Send every request to two providers and keep the first answer",
      why: "It survives an outage, but every request makes two calls, which halves your rate limits and doubles the bill.",
      mod: { unitCapacity: 500 },
      effect: { healthChecks: true },
    },
  ],
};

export const cacheSlot: FlowSlot = {
  id: "cache",
  label: "Cache",
  tier: "entry",
  question: "Can some answers skip the model?",
  options: [
    {
      id: "none",
      name: "No cache",
      icon: "🚫",
      cost: 0,
      blurb: "Every question is a model call",
      why: "The same question asked a thousand times costs a thousand model calls.",
    },
    {
      id: "exact",
      name: "Exact-match cache",
      icon: "🟰",
      cost: 20,
      blurb: "Reuse an answer when the question's text is identical",
      why: "People ask the same thing in different words, so only about 1 in 10 questions hits.",
      mod: { cacheHit: 0.1 },
    },
    {
      id: "semantic",
      name: "Semantic cache",
      icon: "🧠",
      cost: 60,
      blurb: "Reuse an answer when a new question means the same thing, for an hour",
      correct: true,
      why: "Questions that mean the same thing share an answer, so about half never reach the model, and answers expire before they go stale.",
      mod: { cacheHit: 0.5 },
    },
    {
      id: "forever",
      name: "Cache with no expiry",
      icon: "♾️",
      cost: 60,
      blurb: "Reuse answers by meaning, and keep them forever",
      why: "Answers never expire, so questions about things that change get old answers.",
      mod: { cacheHit: 0.6, flaw: "The cache gave yesterday's answer to a question about today's order status." },
    },
  ],
};

export const evalsSlot: FlowSlot = {
  id: "evals",
  label: "Prompt changes",
  tier: "test",
  question: "How is a prompt change checked before it ships?",
  options: [
    {
      id: "eyeball",
      name: "Try a few by hand",
      icon: "👀",
      cost: 0,
      blurb: "Ask five questions and read the answers",
      why: "Five questions you picked yourself miss most of what the change broke.",
    },
    {
      id: "golden",
      name: "Golden set in CI",
      icon: "🏅",
      cost: 30,
      blurb: "Grade 500 known questions on every change, and block it if the score drops",
      correct: true,
      why: "A fixed, graded set shows a drop in quality before any user sees it, and blocks the change.",
      effect: { gate: ["regression"], stops: "The golden set caught the drop in scores, so the prompt change didn't ship." },
    },
    {
      id: "self",
      name: "Model grades itself",
      icon: "🪞",
      cost: 0,
      blurb: "The same model rates its own answers",
      why: "A model grading its own answers tends to approve its own mistakes, so the drop slips through.",
    },
  ],
};

export const contextSlot: FlowSlot = {
  id: "context",
  label: "Context size",
  tier: "context",
  question: "How much of the manual goes into each prompt?",
  options: [
    {
      id: "whole",
      name: "Whole sections",
      icon: "📚",
      cost: 0,
      blurb: "Paste every matching section, about 30,000 tokens a question",
      why: "Providers cap tokens a minute, not just requests. Huge prompts hit that cap at a quarter of the request rate.",
      mod: { unitCapacity: 250 },
    },
    {
      id: "top5",
      name: "Top 5 chunks",
      icon: "🧩",
      cost: 0,
      blurb: "Send the 5 best-matching passages, about 3,000 tokens",
      correct: true,
      why: "Enough context for questions that span two sections, and small enough to stay inside the token limit.",
    },
    {
      id: "top1",
      name: "Top chunk only",
      icon: "1️⃣",
      cost: 0,
      blurb: "Send just the single best passage, about 600 tokens",
      why: "Cheap and fast, but a question about two features only gets the passage for one of them.",
      mod: { flaw: "Questions about two features got half an answer, because only one passage made it into the prompt." },
    },
  ],
};
