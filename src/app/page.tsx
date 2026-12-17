import { NextUp, ProgressSummary, WorldMap, type MapWorld } from "@/components/Progress";
import { levels, worlds } from "@/content/worlds";

const steps = [
  { title: "Clarify", body: "Pick the questions worth asking. The interviewer's answers set the scale." },
  { title: "Estimate", body: "Back-of-the-envelope math: requests a second, storage, code length." },
  { title: "Design", body: "Buy parts within the budget and run real traffic through them." },
  { title: "Deep dive", body: "A twist hits. Your design decision decides whether it holds." },
  { title: "Wrap-up", body: "One follow-up question, then a scorecard for every stage." },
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
          Every level is a real system design interview problem, played in five stages, with traffic that tests your design.
        </p>
      </header>

      <NextUp levels={playable} />
      <ProgressSummary ids={playable.map((level) => level.id)} />

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">How a level works</h2>
        <ol className="grid grid-cols-2 gap-2 [&>li:last-child]:col-span-2">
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
