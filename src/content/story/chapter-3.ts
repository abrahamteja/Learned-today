import type { StoryDef } from "./build";
import { PEAK } from "./traffic";

// Chapter 3, Data, deep: reports that don't slow the shop down, and more orders than one database can write.

export const chapter3: StoryDef[] = [
  {
    number: 12,
    chapter: 3,
    title: "The business wants numbers",
    users: "3.5M shoppers a day, 40 engineers",
    prompt: "The business team runs sales reports every few minutes, straight on the production database.",
    brief: "Reports and checkout fight over the same database. Give the business its own copy, kept fresh.",
    teaches: "Data warehouses, change data capture, OLTP vs OLAP",
    facts: [
      "About 12,000 requests a second at peak",
      "Reports run 600 heavy queries a second during the day",
      "Restocking decisions need numbers from the last few minutes",
      "The primary takes 1,000 queries a second",
    ],
    palette: ["warehouse", "replica", "shard", "server", "objstore", "scheduler"],
    spec: { ...PEAK, services: [{ part: "pay", share: 0.1 }] },
    musts: [],
    budget: 150,
    par: 120,
    slots: [
      {
        id: "feed",
        label: "Warehouse feed",
        tier: "keep",
        question: "How does production data get into the warehouse?",
        options: [
          {
            id: "nightly",
            name: "Copy it nightly",
            icon: "🌙",
            cost: 0,
            blurb: "Dump every table once a night and load it",
            why: "Every report is up to a day old.",
            mod: { flaw: "The sales dashboard was a day old, so the team restocked the plants that sold out yesterday." },
          },
          {
            id: "dual",
            name: "App writes both",
            icon: "✌️",
            cost: 0,
            blurb: "The app saves each order to production and to the warehouse",
            why: "When one of the two writes fails, they disagree, and nobody can tell which is right.",
            mod: { flaw: "Some writes reached only one of the two, and the warehouse's totals no longer match." },
          },
          {
            id: "dag",
            name: "A DAG every 5 minutes",
            icon: "🗓️",
            cost: 0,
            blurb: "A scheduled job drops new rows in object storage, then loads the warehouse",
            why: "It works, and many teams start here, but it runs two more parts and reports trail by up to five minutes. Streaming the changes is leaner and fresher.",
            mod: { needs: ["scheduler", "objstore"] },
          },
          {
            id: "cdc",
            name: "Stream the changes",
            icon: "🌊",
            cost: 0,
            blurb: "Read every change from the database's log and send it over",
            correct: true,
            why: "Change data capture copies each committed change within seconds, without touching the app.",
            mod: {},
          },
        ],
      },
    ],
    waves: [
      {
        title: "Report time",
        brief: "At 5 seconds the business team starts its reports: 600 heavy queries a second on the primary.",
        events: [{ at: 5, kind: "scan", qps: 600, label: "The sales reports started!" }],
      },
      {
        title: "Fresh numbers",
        brief: "At 5 seconds the reports start again. The team needs numbers from minutes ago, not yesterday.",
        opens: ["feed"],
        events: [{ at: 5, kind: "scan", qps: 600, label: "The sales reports started!" }],
      },
    ],
    quiz: [
      {
        prompt: "Why not run sales reports on the production database?",
        options: [
          { text: "Big report queries slow down checkout", correct: true },
          { text: "Production has no sales data" },
          { text: "Reports can't read Postgres" },
        ],
        why: "Production is built for many small fast queries. Reports scan huge amounts of data and crowd them out.",
      },
      {
        prompt: "What is a data warehouse built for?",
        options: [
          { text: "Big questions over lots of history", correct: true },
          { text: "Taking orders" },
          { text: "Storing photos" },
        ],
        why: "Warehouses store data by column, so summing a year of sales is fast. That's OLAP, not OLTP.",
      },
      {
        prompt: "What is change data capture (CDC)?",
        options: [
          { text: "Streaming every change from the database's log", correct: true },
          { text: "A nightly backup" },
          { text: "A kind of cache" },
        ],
        why: "The database already logs every change. CDC reads that log, so the copy stays seconds behind.",
      },
    ],
    takeaway: "Keep reports off production: stream changes into a warehouse built for big questions.",
  },
  {
    number: 13,
    chapter: 3,
    title: "Too many orders for one database",
    users: "3.5M shoppers a day, 50 engineers",
    prompt: "Marketplace sellers now import their whole catalogs and order histories. Writes pour in.",
    brief: "One primary takes 1,000 queries a second, and writes alone are passing that. Split the data.",
    teaches: "Sharding, shard keys, hot spots",
    facts: [
      "About 12,000 requests a second at peak",
      "Seller imports add 1,200 writes a second",
      "Replicas help with reads, not writes",
      "70% of customers are in one country",
    ],
    palette: ["shard", "replica", "cache", "queue"],
    spec: PEAK,
    musts: [],
    budget: 380,
    par: 300,
    carries: { hotShare: 0.5 },
    slots: [
      {
        id: "shard-key",
        label: "Shard key",
        tier: "db",
        question: "How do you decide which shard holds an order?",
        options: [
          {
            id: "country",
            name: "By country",
            icon: "🗺️",
            cost: 0,
            blurb: "Each country's orders live on one shard",
            why: "70% of customers are in one country, so one shard gets most of the writes.",
            mod: { hotShare: 0.7 },
          },
          {
            id: "date",
            name: "By order date",
            icon: "📅",
            cost: 0,
            blurb: "Each month's orders live on one shard",
            why: "Every new order is from today, so all writes land on the newest shard.",
            mod: { hotShare: 1 },
          },
          {
            id: "hash",
            name: "Hash of customer ID",
            icon: "🎲",
            cost: 0,
            blurb: "Hash each customer's ID to pick a shard",
            correct: true,
            why: "Hashes spread customers evenly, and one customer's orders stay together on one shard.",
            mod: { hotShare: 0.5 },
          },
        ],
      },
    ],
    waves: [
      {
        title: "Seller imports",
        brief: "At 5 seconds seller imports start: 1,200 extra writes a second.",
        opens: ["shard-key"],
        events: [{ at: 5, kind: "burst", writes: 1200, label: "Seller imports started!" }],
      },
      {
        title: "Mother's Day",
        brief: "Imports keep running, and at 5 seconds orders rise by 10%.",
        events: [
          { at: 0, kind: "burst", writes: 1200, label: "" },
          { at: 5, kind: "spike", factor: 1.1, label: "Mother's Day orders are rolling in!" },
        ],
      },
    ],
    quiz: [
      {
        prompt: "Replicas take reads. What takes more writes?",
        options: [{ text: "Shards", correct: true }, { text: "More replicas" }, { text: "A bigger cache" }],
        why: "Every replica copies every write. Only splitting the data across primaries spreads the writes.",
      },
      {
        prompt: "What makes a good shard key?",
        options: [
          { text: "It spreads writes evenly and keeps related data together", correct: true },
          { text: "It's the newest field" },
          { text: "It's a country or a date" },
        ],
        why: "A hash of the customer ID spreads load, and a customer's orders still sit on one shard.",
      },
      {
        prompt: "With two shards, one gets 70% of 1,650 writes a second. Can it keep up at 1,000?",
        options: [{ text: "No, it gets about 1,155", correct: true }, { text: "Yes, it gets about 825" }, { text: "Yes, writes are free" }],
        why: "70% of 1,650 is about 1,155, more than one shard takes. An even split gives each 825.",
      },
    ],
    takeaway: "Shard when writes outgrow one primary, and pick a key that spreads writes evenly, like a hash of the customer ID.",
  },
];
