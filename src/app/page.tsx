import Link from "next/link";
import { NextUp, ProgressSummary, WorldMap, type MapWorld } from "@/components/Progress";
import { levels, worlds } from "@/content/worlds";

const steps = [
  { title: "Read the problem", body: "A real interview prompt, its requirements and your budget in coins." },
  { title: "Build on the board", body: "Tap parts into place and plug design choices into sockets." },
  { title: "Survive the waves", body: "Traffic and surprises hit your system. Watch it hold or break, then fix it." },
  { title: "Pass the quiz", body: "Three quick questions to lock in the ideas and clear the level." },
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
          Every level is a real interview problem you solve on the board: place parts, plug in design choices, and survive waves of traffic, crashes and bad deploys.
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
        <p className="text-sm text-gray-300">
          New to a term like L4 load balancer, 401 or mTLS? Every level explains its words, and the{" "}
          <Link href="/glossary" className="text-emerald-400 underline underline-offset-2">
            glossary
          </Link>{" "}
          has them all.
        </p>
      </section>

      <WorldMap worlds={map} />
    </div>
  );
}
