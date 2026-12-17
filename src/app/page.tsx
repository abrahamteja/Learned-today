import Link from "next/link";
import { NextUp, ProgressSummary, ZoneCount } from "@/components/Progress";
import { playableLevels, zones } from "@/content/zones";

const steps = [
  {
    title: "Read the evidence",
    body: "Real logs, metrics, config files and terminal output. After each one, see how an experienced engineer reads it.",
  },
  {
    title: "Stop the damage",
    body: "Health drains every minute and every clue costs time. Wrong moves waste it or make things worse, and you'll see why.",
  },
  {
    title: "Name the root cause",
    body: "Once it's stable, say what actually broke. Fixing it by luck isn't enough for three stars.",
  },
  {
    title: "Stop it happening again",
    body: "Pick the follow-ups a good team would ship, then read the ideas and commands behind the incident.",
  },
];

export default function Home() {
  const playable = playableLevels().map(({ id, title, teaches, tier, zoneName }) => ({ id, title, teaches, tier, zoneName }));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="font-mono text-xs uppercase tracking-widest text-emerald-400">On-call training</p>
        <h1 className="text-3xl font-semibold">Learned Today</h1>
        <p className="text-base text-gray-300">
          Learn how production systems really break by being the engineer on call. Each incident takes about ten minutes
          and teaches one idea you&apos;ll use at work or in an interview.
        </p>
      </header>

      <NextUp levels={playable} />
      <ProgressSummary ids={playable.map((level) => level.id)} />

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">How an incident works</h2>
        <ol className="flex flex-col gap-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/20 font-mono text-xs text-gray-300">
                {index + 1}
              </span>
              <span className="flex flex-col">
                <span className="text-base font-medium">{step.title}</span>
                <span className="text-sm text-gray-400">{step.body}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">Zones</h2>
        {zones.map((zone) => (
          <Link
            key={zone.id}
            href={`/zones/${zone.id}`}
            className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-4 active:bg-white/10"
          >
            <span className="flex flex-col">
              <span className="text-lg font-medium">{zone.name}</span>
              <span className="text-sm text-gray-400">{zone.tagline}</span>
            </span>
            <ZoneCount ids={zone.levels.filter((l) => l.status === "playable").map((l) => l.id)} total={zone.levels.length} />
          </Link>
        ))}
      </section>
    </div>
  );
}
