import type { WebLevel } from "@/game/level";
import type { SimEvent } from "@/sim/level";
import { interview, type InterviewDef } from "./interview";

/** Copying new posts into followers' feeds: 1M posts × 300 followers a day, about 3,500 writes a second. */
const FAN_OUT: SimEvent = { at: 0, kind: "burst", writes: 3500, label: "" };

// World 1: classic system design interview problems. You solve each on the board in waves:
// launch traffic, a twist that needs a design decision, and sometimes a finale. A short quiz ends the level.
// Numbers are round on purpose so the estimates can be done in your head.

const defs: InterviewDef[] = [
  {
    id: "1-1",
    world: 1,
    number: 1,
    title: "Link shortener",
    prompt: "Design a service that turns long links into short ones.",
    brief: "Short links get opened far more often than they're made. Plan for the reads.",
    teaches: "Read-heavy design, caching, ID generation",
    facts: [
      "2 million new links a day",
      "Each link is opened about 100 times",
      "Peak traffic is about twice the average",
      "Links never expire",
      "Codes use letters and digits (62 characters)",
    ],
    estimates: [
      {
        prompt: "About how many redirects a second at peak?",
        options: [{ text: "About 460" }, { text: "About 4,600", correct: true }, { text: "About 46,000" }, { text: "About 460,000" }],
        math: "2M links × 100 opens = 200M redirects a day. A day has about 86,400 seconds, so that's about 2,300 a second, and peak is twice that.",
      },
      {
        prompt: "What's the shortest code that lasts 10 years?",
        options: [{ text: "4 characters" }, { text: "5 characters" }, { text: "6 characters", correct: true }, { text: "8 characters" }],
        math: "2M a day × 365 × 10 is about 7.3 billion links. With 62 characters, 62⁵ is about 916 million, too few. 62⁶ is about 57 billion, plenty.",
      },
    ],
    traffic: { rps: 4600, staticShare: 0, readShare: 0.99, cacheHitRate: 0.8, distanceMs: 40 },
    goal: { p95Ms: 130, budget: 690, par: 550 },
    start: { lb: 1, server: 2 },
    palette: ["server", "cache", "replica", "cdn", "queue", "shard"],
    events: [],
    deepDive: {
      twist: "A news site imports its archive: 600 new links a second for 12 seconds, on top of normal traffic.",
      question: "How does a server make a new short code?",
      label: "ID generator",
      tier: "app",
      events: [{ at: 8, kind: "burst", writes: 600, until: 20, label: "The archive import started!" }],
      options: [
        {
          text: "Hash the long link and keep the first 6 characters",
          short: "Hash the link",
          icon: "#️⃣",
          why: "Hashes collide, so every new link needs a lookup first and a retry when it clashes. That doubles the writes.",
          mod: { writeCost: 2 },
        },
        {
          text: "Keep one counter in the database that every server increments",
          short: "One DB counter",
          icon: "🔢",
          why: "Every new link waits for the same locked row, so writes top out at a few hundred a second, and that row is a single point of failure.",
          mod: { writeCap: 300 },
        },
        {
          text: "Give each server a block of 1,000 numbers at a time and turn them into letters and digits",
          short: "ID blocks",
          icon: "🧱",
          correct: true,
          why: "Servers only touch the shared counter once per 1,000 links, so new links cost one write each and never collide.",
          mod: {},
        },
      ],
    },
    finale: {
      title: "The cache restarts",
      brief: "At 8 seconds the cache node reboots empty. Every redirect misses until it fills up again.",
      events: [{ at: 8, kind: "flush", label: "The cache restarted empty!" }],
      socket: {
        id: "misses",
        label: "Cache misses",
        tier: "cache",
        question: "Thousands of requests miss the same keys at once. What happens on a miss?",
        options: [
          {
            text: "Each request that misses reads the database and fills the cache",
            short: "Every miss reads",
            icon: "🌊",
            why: "Hundreds of requests for the same popular link all miss together and all hit the database. That's a cache stampede.",
            mod: {},
          },
          {
            text: "Add random jitter to each key's expiry time",
            short: "Jitter the TTLs",
            icon: "🎲",
            why: "Jitter stops keys from expiring together, but a restart empties them all at once, so the stampede still comes.",
            mod: {},
          },
          {
            text: "The first miss for a key reads the database; the rest wait for its answer",
            short: "Single flight",
            icon: "🎟️",
            correct: true,
            cost: 20,
            why: "One read per popular key instead of hundreds, so the database rides out the cold cache while it fills.",
            mod: { coalesce: true },
          },
        ],
      },
    },
    question: {
      prompt: "Marketing wants to count every click. Which redirect do you send?",
      options: [
        {
          text: "302 Found, so every click comes back through us",
          correct: true,
          why: "A 302 is temporary, so browsers ask you every time and you can count each click.",
        },
        {
          text: "301 Moved Permanently, so browsers remember it",
          why: "Browsers cache a 301 and skip you next time. That saves load but loses the clicks marketing wants.",
        },
        {
          text: "A page with a script that sends people on",
          why: "It works, but it adds a whole page load to every click and breaks for anything that doesn't run scripts.",
        },
      ],
    },
    takeaway: "Read-heavy systems live on the cache, and IDs should be made without a shared lock.",
  },
  {
    id: "1-2",
    world: 1,
    number: 2,
    title: "Rate limiter",
    prompt: "Design a rate limiter for a public API.",
    brief: "A scraper is eating half your capacity. Stop it without hurting real customers.",
    teaches: "Rate limiting, shared counters, atomic updates",
    facts: [
      "6,000 requests a second at peak",
      "Half of it comes from one scraper",
      "Limit: 100 requests a minute per API key",
      "Callers over the limit get HTTP 429",
      "About 10 million API keys",
    ],
    estimates: [
      {
        prompt: "If the limiter turns the scraper away, how many requests a second reach your servers?",
        options: [{ text: "300" }, { text: "3,000", correct: true }, { text: "6,000" }, { text: "12,000" }],
        math: "Half of 6,000 is the scraper. Turn it away and 3,000 real requests a second remain.",
      },
      {
        prompt: "How much memory for a counter per API key, at about 50 bytes each?",
        options: [{ text: "About 5 MB" }, { text: "About 500 MB", correct: true }, { text: "About 50 GB" }, { text: "About 5 TB" }],
        math: "10 million keys × 50 bytes is 500 million bytes, about 500 MB. That fits in memory on one machine.",
      },
    ],
    traffic: { rps: 6000, staticShare: 0, readShare: 0.9, cacheHitRate: 0.7, distanceMs: 40, abuseShare: 0.5 },
    goal: { p95Ms: 200, budget: 300, par: 240 },
    start: { lb: 1, server: 2, cache: 1, replica: 1 },
    palette: ["limiter", "server", "proxy", "replica"],
    events: [],
    deepDive: {
      twist: "The scraper notices the 429s and doubles its traffic.",
      question: "Where does the limiter keep its counters?",
      label: "Counter store",
      tier: "entry",
      events: [{ at: 10, kind: "spike", factor: 2, target: "abuse", until: 25, label: "The scraper doubled its traffic!" }],
      options: [
        {
          text: "In each server's own memory",
          short: "Server memory",
          icon: "🧠",
          why: "Behind a load balancer, each server counts on its own, so a key gets its limit once per server. Most of the scraper gets through.",
          mod: { abuseLeak: 0.6 },
        },
        {
          text: "In the main database, one row per API key",
          short: "Database rows",
          icon: "🗄️",
          why: "Every single request, even the ones you turn away, now writes to the database. The limiter becomes the load.",
          mod: { limiterDbWrites: 1 },
        },
        {
          text: "In a shared in-memory store, like Redis, with a token bucket per key",
          short: "Redis buckets",
          icon: "🪣",
          correct: true,
          why: "Every server sees the same count, updates take well under a millisecond, and the database never hears about it.",
          mod: {},
        },
      ],
    },
    question: {
      prompt: "Two servers both read a key's count as 99 and both let a request through. How do you stop that?",
      options: [
        {
          text: "Make check-and-add one atomic step in the store, like INCR or a small script",
          correct: true,
          why: "If reading and adding happen as one step, no second request can sneak in between them.",
        },
        { text: "Wait a few milliseconds between the check and the write", why: "That makes the gap wider, not closed." },
        { text: "Set the limit to 98 to leave some room", why: "With more servers the overshoot grows. It hides the race instead of fixing it." },
      ],
    },
    takeaway: "Turn bad traffic away at the door, and keep shared counters in fast, shared memory with atomic updates.",
  },
  {
    id: "1-3",
    world: 1,
    number: 3,
    title: "News feed",
    prompt: "Design the home feed for a social app.",
    brief: "Feeds are read far more than posts are written. Then a celebrity posts.",
    teaches: "Fan-out on write vs read, the celebrity problem",
    facts: [
      "20 million people a day, about 10 feed opens each",
      "1 million new posts a day",
      "Most accounts have about 300 followers; a few have tens of millions",
      "New posts show up within seconds",
      "Peak is about 3 times the average",
    ],
    estimates: [
      {
        prompt: "About how many feed opens a second at peak?",
        options: [{ text: "About 700" }, { text: "About 7,000", correct: true }, { text: "About 70,000" }, { text: "About 700,000" }],
        math: "20M people × 10 opens = 200M a day. That's about 2,300 a second on average, and peak is 3 times that.",
      },
      {
        prompt: "If every post is copied into each follower's feed, how many feed inserts a second on average?",
        options: [{ text: "About 35" }, { text: "About 350" }, { text: "About 3,500", correct: true }, { text: "About 35,000" }],
        math: "1M posts × 300 followers = 300M feed inserts a day, about 3,500 a second. One post becomes 300 writes.",
      },
    ],
    traffic: { rps: 7000, staticShare: 0, readShare: 0.97, cacheHitRate: 0.9, distanceMs: 40 },
    goal: { p95Ms: 200, budget: 900, par: 720 },
    start: { lb: 1, server: 4 },
    palette: ["server", "pooler", "cache", "replica", "shard", "queue"],
    events: [FAN_OUT],
    launch: {
      id: "store",
      label: "Feed store",
      tier: "data",
      question: "Where do the precomputed feeds live?",
      options: [
        {
          text: "Postgres: one primary takes every feed insert",
          short: "SQL primary",
          icon: "🐘",
          why: "Feed inserts alone are 3,500 a second, and one primary takes about 1,000. You'd need several shards to keep up.",
          mod: {},
        },
        {
          text: "Cassandra: rows keyed by user, sorted by time, spread over a cluster",
          short: "Wide-column",
          icon: "🗃️",
          correct: true,
          cost: 100,
          why: "Appends spread over many nodes by user, so 6,000 writes a second is routine, and reading a feed is one sorted slice.",
          mod: { primaryQps: 6000 },
        },
        {
          text: "MongoDB: each feed is one document holding a list of post IDs",
          short: "One doc per feed",
          icon: "📄",
          why: "Every insert rewrites a growing document, so one new post costs several writes, and busy feeds hit the size limit.",
          mod: { primaryQps: 3000, writeCost: 3 },
        },
      ],
    },
    deepDive: {
      twist: "A celebrity with 20 million followers posts, and fans pile in to see it.",
      question: "How does the celebrity's post get into followers' feeds?",
      label: "Feed fan-out",
      tier: "app",
      events: [
        FAN_OUT,
        { at: 10, kind: "burst", writes: 300, until: 22, label: "A celebrity with 20 million followers just posted!" },
        { at: 10, kind: "spike", factor: 1.2, until: 22, label: "" },
      ],
      options: [
        {
          text: "Push it: copy the post into all 20 million feeds right away",
          short: "Push to all",
          icon: "📤",
          why: "One post becomes 20 million writes. Whether they hit the database or a queue, feeds fall minutes behind.",
          mod: { burstFactor: 60 },
        },
        {
          text: "Pull it: build every feed at read time from the accounts you follow",
          short: "Pull on read",
          icon: "📥",
          why: "Nothing is precomputed, so every feed open runs a big query. The cache stops helping and the database drowns in reads.",
          mod: { cacheHitRate: 0.2 },
        },
        {
          text: "Mix: push posts from normal accounts, and merge celebrity posts in at read time from the cache",
          short: "Hybrid",
          icon: "🔀",
          correct: true,
          why: "Normal posts stay cheap to read, and the celebrity's post is written once and cached once, however many follow them.",
          mod: {},
        },
      ],
    },
    question: {
      prompt: "Someone unfollows an account, and its posts stay in their feed for a minute. Is that OK?",
      options: [
        {
          text: "Yes. The feed can be eventually consistent; filter unfollowed accounts when reading",
          correct: true,
          why: "A minute of staleness is harmless here, and filtering at read time hides it anyway.",
        },
        { text: "No. Rebuild their whole feed immediately", why: "That's a heavy job for a small, temporary mismatch." },
        { text: "No. Lock their feed until the unfollow finishes", why: "Locks on the hot read path slow everyone for no real gain." },
      ],
    },
    takeaway: "Fan-out on write makes reads cheap until one account has millions of followers, so mix push and pull.",
  },
  {
    id: "1-4",
    world: 1,
    number: 4,
    title: "Photo sharing",
    prompt: "Design a photo-sharing app.",
    brief: "Photos are heavy and users are everywhere. And they want to see their own post right away.",
    teaches: "CDNs, object storage, read replicas, read-your-writes",
    facts: [
      "500,000 uploads a day, about 2 MB each",
      "1 million people a day, about 100 photo views each",
      "Users are worldwide, and 30% are on slow phone networks",
      "Posters must see their own photo right away",
      "Peak is about 3 times the average",
    ],
    estimates: [
      {
        prompt: "How much new photo storage a day?",
        options: [{ text: "About 1 GB" }, { text: "About 1 TB", correct: true }, { text: "About 1 PB" }, { text: "About 10 PB" }],
        math: "500,000 photos × 2 MB = 1,000,000 MB, which is about 1 TB a day.",
      },
      {
        prompt: "And over a year?",
        options: [{ text: "About 3.6 TB" }, { text: "About 36 TB" }, { text: "About 365 TB", correct: true }, { text: "About 3.6 PB" }],
        math: "1 TB a day × 365 days is about 365 TB, which is why photos go in object storage, not the database.",
      },
    ],
    traffic: { rps: 7000, staticShare: 0.5, readShare: 0.95, cacheHitRate: 0.6, distanceMs: 60, slowShare: 0.3 },
    goal: { p95Ms: 200, budget: 480, par: 380 },
    start: { lb: 1, server: 3, cache: 1 },
    palette: ["cdn", "proxy", "server", "replica", "shard"],
    events: [],
    deepDive: {
      twist: "Replicas run a few seconds behind the primary. People post a photo, open their profile, and it isn't there.",
      question: "Where do you read a user's own profile from right after they post?",
      label: "Read routing",
      tier: "data",
      events: [{ at: 10, kind: "spike", factor: 1.1, until: 20, label: "Replication fell 5 seconds behind!" }],
      options: [
        {
          text: "From any replica, like every other read",
          short: "Any replica",
          icon: "📚",
          why: "For a few seconds after posting, people can't see their own photo. They post it again and you get duplicates.",
          mod: { flaw: "People who just posted can't see their own photo, so they post it again." },
        },
        {
          text: "Send every read to the primary",
          short: "All to primary",
          icon: "🎯",
          why: "Fresh everywhere, but the primary now carries every read and falls over. The replicas sit idle.",
          mod: { primaryReadShare: 1 },
        },
        {
          text: "Read from the primary for a minute after a user writes, and from replicas otherwise",
          short: "Primary after write",
          icon: "⏱️",
          correct: true,
          why: "Only the poster needs fresh data, and only briefly, so the primary takes a tiny share of reads.",
          mod: { primaryReadShare: 0.05 },
        },
      ],
    },
    question: {
      prompt: "Where should the photo files themselves live?",
      options: [
        {
          text: "In object storage like S3, with the database holding only the details and the file's address",
          correct: true,
          why: "Object storage is cheap, durable and built for big files, and the CDN can serve straight from it.",
        },
        { text: "In the database, as binary blobs", why: "Hundreds of terabytes of blobs make backups, replicas and queries slow and costly." },
        { text: "On the app servers' disks", why: "Lose a server and you lose photos, and you can't add or remove servers freely." },
      ],
    },
    takeaway: "Put heavy files in object storage behind a CDN, and give users fresh reads only for what they just wrote.",
  },
  {
    id: "1-5",
    world: 1,
    number: 5,
    title: "Sneaker drop",
    boss: true,
    prompt: "Design checkout for a limited sneaker drop: 1,000 pairs, 200,000 buyers.",
    brief: "Everyone taps Buy in the same minute. Don't fall over, and never sell a pair twice.",
    teaches: "Hot keys, queues, atomic stock, idempotency",
    facts: [
      "200,000 buyers in the first minute",
      "1,000 pairs in stock",
      "Buyers tap about 3 times each while waiting",
      "Never sell more pairs than exist",
      "Failed payments return the pair within minutes",
    ],
    estimates: [
      {
        prompt: "About how many requests a second in that first minute?",
        options: [{ text: "About 1,000" }, { text: "About 10,000", correct: true }, { text: "About 100,000" }, { text: "About 1,000,000" }],
        math: "200,000 buyers × 3 taps = 600,000 requests in 60 seconds, which is 10,000 a second.",
      },
      {
        prompt: "What share of buyers get a pair?",
        options: [{ text: "50%" }, { text: "5%" }, { text: "0.5%", correct: true }, { text: "0.05%" }],
        math: "1,000 pairs ÷ 200,000 buyers = 0.005, or half a percent. Nearly every answer is 'sold out'.",
      },
    ],
    traffic: { rps: 10000, staticShare: 0.6, readShare: 0.9, cacheHitRate: 0.8, distanceMs: 40 },
    goal: { p95Ms: 250, budget: 1080, par: 860 },
    start: { lb: 1, server: 2 },
    palette: ["dns", "cdn", "lb", "server", "pooler", "cache", "replica", "shard", "queue"],
    events: [{ at: 14, kind: "kill", part: "server", label: "A server crashed under the load!" }],
    deepDive: {
      twist: "The drop opens and thousands of buy orders land in the same few seconds.",
      question: "How do you take a pair out of stock?",
      label: "Stock counter",
      tier: "data",
      events: [
        { at: 8, kind: "burst", writes: 800, until: 20, label: "The drop is open! Buy orders are flooding in." },
        { at: 12, kind: "kill", part: "server", label: "A server crashed under the load!" },
      ],
      options: [
        {
          text: "Each purchase locks the stock row in the database, checks it and takes one",
          short: "Lock the row",
          icon: "🔒",
          why: "Correct, but every buyer waits in line for one row. Orders time out long before the line clears.",
          mod: { writeCap: 200 },
        },
        {
          text: "Take one off an atomic counter in the cache, then queue the order for the database",
          short: "Atomic + queue",
          icon: "⚛️",
          correct: true,
          why: "The cache decrements stock in one step thousands of times a second, and the queue feeds orders to the database at a pace it can take.",
          mod: {},
        },
        {
          text: "Check stock in the app, then write the order without a lock",
          short: "No lock",
          icon: "🙈",
          why: "Two buyers read '1 left' at the same moment and both get it. You sell pairs you don't have.",
          mod: { flaw: "Two buyers saw the last pair at the same moment and both bought it. You oversold." },
        },
      ],
    },
    finale: {
      title: "The front door fails",
      brief: "Mid-drop, at 12 seconds, a load balancer dies. Users whose DNS answer points at it get nothing.",
      events: [
        { at: 8, kind: "burst", writes: 800, until: 20, label: "The drop is open! Buy orders are flooding in." },
        { at: 12, kind: "kill", part: "lb", label: "A load balancer just died!" },
      ],
    },
    question: {
      prompt: "A buyer's phone drops signal and the app retries the order. How do you avoid charging twice?",
      options: [
        {
          text: "Send an idempotency key with each order and ignore repeats of the same key",
          correct: true,
          why: "The retry carries the same key, so the server returns the first result instead of charging again.",
        },
        { text: "Ask buyers not to tap twice", why: "Retries come from the network and the app, not just from people." },
        { text: "Refund duplicates at the end of the day", why: "You've already charged people twice, and you may have sold stock you don't have." },
      ],
    },
    takeaway: "Protect the hot spot: atomic counters in memory, a queue in front of the database, and idempotent orders.",
  },
];

export const world1: WebLevel[] = defs.map(interview);
