import type { FlowLevel } from "@/game/level";
import { modelReleaseSlot, retrainSlot, servingSlot } from "./ml-slots";

// World 4: MLOps. Get models to production and keep their answers right. A bad model raises no
// errors, it just answers wrong, so the board needs quality signals as well as capacity.

const base = { engine: "flow" as const, world: 4 };

export const world4: FlowLevel[] = [
  {
    ...base,
    id: "4-1",
    number: 1,
    title: "Feature store",
    prompt: "Design the features behind a fraud model that scores every card payment.",
    brief: "Live, the model must see the same inputs it learned from, and see them fresh.",
    teaches: "Training-serving skew, online and offline features",
    facts: [
      "3,000 payments a second to score",
      "A replica scores 1,000 a second",
      "Training reads its features from the warehouse in SQL",
      "Users notice wrong answers after about 10 seconds",
      "No saved model versions: going back means retraining, 12 seconds",
    ],
    spec: { kit: "ml", rate: 3000, sloPct: 99, rollout: "all", rollbackS: 12 },
    budget: 200,
    par: 160,
    start: { gateway: 1, replica: 2 },
    palette: ["replica"],
    slots: [
      {
        id: "features",
        label: "Features",
        tier: "train",
        question: "How does the live model get its features?",
        options: [
          {
            id: "app",
            name: "Rewrite in the app",
            icon: "🧮",
            cost: 0,
            blurb: "Training uses the SQL; the app recomputes each feature in its own code",
            why: "Two copies of the same logic drift apart, so the model sees different inputs live than it trained on.",
            effect: { gate: ["stale"], stops: "The app computed fresh features on the spot." },
          },
          {
            id: "nightly",
            name: "Nightly table",
            icon: "🌙",
            cost: 30,
            blurb: "Precompute features once a night; training and serving both read it",
            why: "Training matches serving, but the features are up to a day old, so fast-moving fraud slips past.",
            effect: { gate: ["skew"], stops: "Training and serving read the same table, so the inputs match." },
          },
          {
            id: "store",
            name: "Feature store",
            icon: "🗃️",
            cost: 60,
            blurb: "One definition per feature, served offline for training and online, fresh",
            correct: true,
            why: "One definition feeds both training and serving, and the online side stays fresh, so neither skew nor stale inputs get in.",
            effect: { gate: ["skew", "stale"], stops: "The feature store gave the model the same fresh inputs it trained on." },
          },
        ],
      },
    ],
    waves: [
      {
        title: "The new model",
        brief: "A model trained on the SQL features goes live at 8 seconds. Will it see the same inputs in production?",
        opens: ["features"],
        events: [{ at: 8, kind: "change", tags: ["skew"], errorRate: 0.3, silent: true, label: "The new fraud model is going live." }],
      },
      {
        title: "Fraud changes fast",
        brief: "At 6 seconds fraudsters switch tactics. Only features from the last few minutes show it.",
        events: [{ at: 6, kind: "change", tags: ["stale"], errorRate: 0.25, silent: true, label: "Fraudsters just switched tactics!" }],
      },
    ],
    quiz: [
      {
        prompt: "Each payment needs 50 features, and 3,000 payments arrive a second. How many feature lookups a second?",
        options: [{ text: "About 15,000" }, { text: "About 150,000", correct: true }, { text: "About 1.5 million" }, { text: "About 50" }],
        why: "50 × 3,000 is 150,000 lookups a second, which is why the online side is a fast key-value store.",
      },
      {
        prompt: "What is training-serving skew?",
        options: [
          { text: "The model sees different inputs live than it did in training", correct: true },
          { text: "Training takes longer than serving" },
          { text: "Serving uses more GPUs than training" },
        ],
        why: "Same name, different math: two copies of feature code drift apart, and the model quietly gets worse.",
      },
      {
        prompt: "Why does a feature store have an offline side and an online side?",
        options: [
          { text: "Offline serves big training reads; online serves one row fast at prediction time", correct: true },
          { text: "Offline is a backup of online" },
          { text: "Online is only for testing" },
        ],
        why: "Training scans history in bulk, while a live prediction needs one user's features in milliseconds. One definition feeds both.",
      },
    ],
    takeaway: "Define each feature once and serve it both ways: offline for training, and online and fresh for predictions.",
  },
  {
    ...base,
    id: "4-2",
    number: 2,
    title: "Model registry",
    prompt: "Design how new versions of a search ranking model reach production, and get pulled back.",
    brief: "Some new models will be wrong. Make going back to a good one fast and safe.",
    teaches: "Model versions, quality monitoring, rollback",
    facts: [
      "3,000 searches a second on 3 replicas",
      "A bad model raises no errors; it just gives wrong answers",
      "Users notice wrong results after about 10 seconds",
      "Going back by hand takes 4 seconds with a saved version",
      "Without one, it means retraining the old model: 12 seconds",
    ],
    spec: { kit: "ml", rate: 3000, sloPct: 99, rollout: "all", rollbackS: 12 },
    budget: 190,
    par: 150,
    start: { gateway: 1, replica: 3 },
    palette: ["monitor", "rollback"],
    slots: [
      {
        id: "versions",
        label: "Model versions",
        tier: "release",
        question: "Where do trained models go?",
        options: [
          {
            id: "overwrite",
            name: "Overwrite the file",
            icon: "📄",
            cost: 0,
            blurb: "Each new model replaces model.pkl on the servers",
            why: "With nothing saved, going back means retraining the old model, which takes far too long.",
          },
          {
            id: "registry",
            name: "Model registry",
            icon: "🗂️",
            cost: 40,
            blurb: "Every version saved with its data, code, metrics and stage",
            correct: true,
            why: "Every version is kept and labelled, so rolling back is a quick switch to the last good one.",
            effect: { versioned: true },
          },
          {
            id: "backup",
            name: "Last week's backup",
            icon: "💾",
            cost: 10,
            blurb: "Keep a copy of last week's model on a shared drive",
            why: "You can go back, but only to a week-old model, losing every good version since.",
            effect: { versioned: true },
            mod: { flaw: "Your only backup is last week's model, so rolling back loses everything learned since." },
          },
        ],
      },
    ],
    waves: [
      {
        title: "A bad model",
        brief: "A new model with a training bug goes live at 6 seconds. It answers every search, just wrongly.",
        opens: ["versions"],
        events: [{ at: 6, kind: "change", tags: ["model"], errorRate: 0.12, silent: true, label: "A new model with a training bug is going live." }],
      },
      {
        title: "Good, then bad",
        brief: "A better model goes live at 4 seconds, and a broken one follows at 15. Get back to the good one.",
        events: [
          { at: 4, kind: "change", tags: ["model"], errorRate: 0, silent: true, label: "An improved model is going live." },
          { at: 15, kind: "change", tags: ["model"], errorRate: 0.12, silent: true, label: "Another new model, with a bug, is going live." },
        ],
      },
    ],
    quiz: [
      {
        prompt: "A model is retrained every week and each version is 2 GB. About how much does a year of versions take?",
        options: [{ text: "About 10 GB" }, { text: "About 100 GB", correct: true }, { text: "About 1 TB" }, { text: "About 10 TB" }],
        why: "52 weeks × 2 GB is 104 GB. That's cheap next to retraining an old model from scratch.",
      },
      {
        prompt: "What does a model registry record besides the model file?",
        options: [
          { text: "The data, code and metrics it was trained with", correct: true },
          { text: "Who is using the model right now" },
          { text: "The servers it runs on" },
        ],
        why: "That lineage lets you reproduce a version, compare it with others and know which one is safe to go back to.",
      },
      {
        prompt: "Why wouldn't error-rate alerts catch the bad model?",
        options: [
          { text: "It returned answers, just wrong ones, so nothing errored", correct: true },
          { text: "Alerts don't work on GPUs" },
          { text: "The model was too slow" },
        ],
        why: "Bad models fail quietly. You need quality signals, like prediction drift or delayed labels, to see them.",
      },
    ],
    takeaway: "Keep every model in a registry and watch prediction quality, so a bad model is rolled back in seconds, not retrained.",
  },
  {
    ...base,
    id: "4-3",
    number: 3,
    title: "Serving on GPUs",
    prompt: "Design serving for an image model that tags 4,000 photos a second.",
    brief: "The model is big. Answer within 200 ms without a GPU for every request.",
    teaches: "GPUs, dynamic batching, throughput vs latency, N+1 capacity",
    facts: [
      "4,000 requests a second, 7,200 at the evening peak",
      "Answers must come back within 200 ms",
      "A replica costs $100, and the GPU setup $100 once",
      "Hardware fails: the peak must survive losing one replica",
      "Goal: 99% of requests answered right",
    ],
    spec: { kit: "ml", rate: 4000, sloPct: 99, rollout: "all" },
    budget: 750,
    par: 600,
    start: { gateway: 1, replica: 1 },
    palette: ["replica", "monitor", "pipeline"],
    slots: [servingSlot],
    waves: [
      {
        title: "Launch",
        brief: "4,000 photos a second for a large model. Pick the hardware, then add replicas.",
        opens: ["serving"],
        events: [],
      },
      {
        title: "Evening peak",
        brief: "At 8 seconds traffic climbs 80% over 2 seconds and stays there.",
        events: [{ at: 8, kind: "spike", factor: 1.8, ramp: 2, label: "The evening peak is here!" }],
      },
      {
        title: "A GPU dies at peak",
        brief: "Peak traffic again, and at 12 seconds a replica's GPU fails. Can the rest carry the load?",
        events: [
          { at: 4, kind: "spike", factor: 1.8, ramp: 2, label: "The evening peak is here!" },
          { at: 12, kind: "kill", part: "replica", label: "A replica's GPU just failed!" },
        ],
      },
    ],
    quiz: [
      {
        prompt: "A GPU replica with batching serves 1,500 a second. How many for a 7,200 peak?",
        options: [{ text: "4" }, { text: "5", correct: true }, { text: "8" }, { text: "12" }],
        why: "7,200 ÷ 1,500 is 4.8, so 5 replicas. Always round up.",
      },
      {
        prompt: "What does dynamic batching trade?",
        options: [
          { text: "A few milliseconds of waiting for much more throughput", correct: true },
          { text: "Accuracy for speed" },
          { text: "Memory for disk" },
        ],
        why: "Waiting 10 ms to group requests lets the GPU work on many at once, multiplying what each replica serves.",
      },
      {
        prompt: "Why not make batches as big as possible?",
        options: [
          { text: "Every request waits for its batch to fill, which breaks the latency goal", correct: true },
          { text: "GPUs can't hold big batches" },
          { text: "Big batches make answers less accurate" },
        ],
        why: "Throughput and latency pull against each other. Cap the wait so the slowest request still meets the goal.",
      },
    ],
    takeaway: "Serve big models on GPUs with dynamic batching: a short wait to group requests buys several times the throughput.",
  },
  {
    ...base,
    id: "4-4",
    number: 4,
    title: "Drift and retraining",
    prompt: "Design how a shopping recommender stays accurate as shoppers change.",
    brief: "Behavior shifts slowly, then suddenly. Notice drift and retrain before answers go stale.",
    teaches: "Data drift, monitoring, automated retraining",
    facts: [
      "3,000 recommendations a second on 3 replicas",
      "Users notice bad picks after about 10 seconds",
      "Retraining by hand takes 10 seconds",
      "A person needs 4 seconds to start a retrain",
      "Goal: 99% of answers right",
    ],
    spec: { kit: "ml", rate: 3000, sloPct: 99, rollout: "all" },
    budget: 200,
    par: 160,
    start: { gateway: 1, replica: 3 },
    palette: ["monitor", "pipeline"],
    slots: [retrainSlot],
    waves: [
      {
        title: "Slow drift",
        brief: "Shoppers' habits shift from 5 seconds on, and the model gets a little more wrong every second.",
        opens: ["retrain"],
        events: [{ at: 5, kind: "drift", slope: 0.01, label: "Shopping habits are starting to shift." }],
      },
      {
        title: "A sudden shift",
        brief: "A holiday hits at 8 seconds. Behavior changes fast, and so does the share of wrong answers.",
        events: [{ at: 8, kind: "drift", slope: 0.025, label: "The holiday rush changed everything!" }],
      },
    ],
    quiz: [
      {
        prompt: "A model launched 92% accurate and loses half a point a week. How long until it hits an 88% floor?",
        options: [{ text: "4 weeks" }, { text: "8 weeks", correct: true }, { text: "16 weeks" }, { text: "A year" }],
        why: "4 points to lose at half a point a week is 8 weeks. That's the longest safe gap between retrains, if nothing sudden happens.",
      },
      {
        prompt: "What is data drift?",
        options: [
          { text: "Live inputs stop looking like the training data", correct: true },
          { text: "The model file gets corrupted" },
          { text: "Servers' clocks fall out of sync" },
        ],
        why: "The world changes and the model doesn't. Watching inputs and predictions shows it before labels arrive.",
      },
      {
        prompt: "The true labels arrive a week late. How can you spot drift today?",
        options: [
          { text: "Compare live inputs and predictions with the training data", correct: true },
          { text: "Wait for the labels" },
          { text: "Retrain every hour no matter what" },
        ],
        why: "A shift in the distributions shows up at once, while accuracy needs labels. Watch both.",
      },
    ],
    takeaway: "Watch inputs and predictions for drift, and let the alert start an automated retrain, so a shift costs seconds, not days.",
  },
  {
    ...base,
    id: "4-5",
    number: 5,
    title: "Holiday model launch",
    boss: true,
    prompt: "It's the holiday rush, and a new recommendation model has to ship during it.",
    brief: "Traffic doubles, one new model is broken, and shoppers drift. Keep 99% of answers right.",
    teaches: "Everything at once: batching, shadow releases, drift and retraining",
    facts: [
      "3,000 requests a second, doubling over 3 seconds",
      "The model needs a GPU, like in Serving on GPUs",
      "Two new models go live during the rush",
      "Users notice wrong answers after about 10 seconds",
      "Goal: 99% of answers right",
    ],
    spec: { kit: "ml", rate: 3000, sloPct: 99 },
    budget: 750,
    par: 600,
    start: { gateway: 1, replica: 2 },
    palette: ["replica", "monitor", "pipeline", "rollback"],
    slots: [modelReleaseSlot, servingSlot, retrainSlot],
    waves: [
      {
        title: "The rush starts",
        brief: "Traffic doubles over 3 seconds, and a better model goes live at 12 seconds.",
        opens: ["serving", "release"],
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 3, label: "The holiday rush is here!" },
          { at: 12, kind: "change", tags: ["model"], errorRate: 0, silent: true, label: "A better model is going live." },
        ],
      },
      {
        title: "A broken model",
        brief: "In the middle of the rush, a new model with a bug goes live at 10 seconds.",
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 3, label: "The holiday rush is here!" },
          { at: 10, kind: "change", tags: ["model"], errorRate: 0.3, silent: true, label: "A new model with a bug is going live." },
        ],
      },
      {
        title: "Drift at the peak",
        brief: "Holiday shoppers behave like nobody the model has seen. Answers start drifting at 6 seconds.",
        opens: ["retrain"],
        events: [
          { at: 4, kind: "spike", factor: 2, ramp: 3, label: "The holiday rush is here!" },
          { at: 6, kind: "drift", slope: 0.02, label: "Holiday shoppers are behaving differently!" },
        ],
      },
    ],
    quiz: [
      {
        prompt: "Peak is 6,000 a second, a replica does 1,500, and a shadow run borrows 20%. How many replicas?",
        options: [{ text: "4" }, { text: "5", correct: true }, { text: "6" }, { text: "8" }],
        why: "While the shadow runs you need 6,000 ÷ 0.8 = 7,500 of capacity. 7,500 ÷ 1,500 is 5 replicas.",
      },
      {
        prompt: "Why shadow a new model instead of sending it a small share of users?",
        options: [
          { text: "You compare its answers before any user sees them", correct: true },
          { text: "A shadow needs no extra capacity" },
          { text: "Small releases don't work for models" },
        ],
        why: "A small release still shows wrong answers to some users, and the labels to judge them come late. A shadow compares outputs first.",
      },
      {
        prompt: "Which change keeps drift from costing a whole day?",
        options: [
          { text: "An alert that starts the retraining pipeline", correct: true },
          { text: "A bigger model" },
          { text: "More replicas" },
        ],
        why: "Detection plus automated retraining turns drift into seconds of wrong answers instead of hours.",
      },
    ],
    takeaway: "At peak, batch on GPUs, prove new models in shadow, and let drift alerts start retraining on their own.",
  },
];
