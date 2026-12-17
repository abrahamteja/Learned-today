import { NextUp, ProgressSummary, WorldMap, type MapWorld } from "@/components/Progress";
import { levels, worlds } from "@/content/worlds";

const steps = [
  { title: "Build", body: "Tap parts to add them: load balancers, caches, CDNs, replicas, queues. Each one costs coins." },
  { title: "Run traffic", body: "Watch requests flow. Anything that can't keep up turns red and breaks." },
  { title: "Survive the surprise", body: "Mid-run, a server dies or traffic spikes. Your design has to hold." },
  { title: "Answer the interviewer", body: "One tradeoff question per level, the kind system design interviews ask." },
];

export default function Home() {
  const map: MapWorld[] = worlds.map((world) => ({
    number: world.number,
    name: world.name,
    tagline: world.tagline,
    coming: world.coming,
    levels: world.levels.map(({ id, title, teaches, boss }) => ({ id, title, teaches, boss })),
  }));
  const playable = levels.map(({ id, title, teaches, boss }) => ({ id, title, teaches, boss }));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="font-mono text-xs uppercase tracking-widest text-emerald-400">System design, played</p>
        <h1 className="text-3xl font-semibold">Learned Today</h1>
        <p className="text-base text-gray-300">
          Build systems that survive real traffic, one level at a time. Every level is an architecture idea interviewers ask about.
        </p>
      </header>

      <NextUp levels={playable} />
      <ProgressSummary ids={playable.map((level) => level.id)} />

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">How a level works</h2>
        <ol className="grid grid-cols-2 gap-2">
          {steps.map((step, index) => (
            <li key={step.title} className="rounded-xl border border-white/10 p-3">
              <span className="font-mono text-xs text-amber-300">{index + 1}</span>
              <p className="text-base font-medium">{step.title}</p>
              <p className="text-xs text-gray-400">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <WorldMap worlds={map} />
    </div>
  );
}
