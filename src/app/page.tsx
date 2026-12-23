import Link from "next/link";
import { LayersCard } from "@/components/LayersCard";
import { NextUp, ProgressSummary, WorldMap, type MapWorld } from "@/components/Progress";
import { STORY_WORLD, levelBadge, levelName, levels, worlds } from "@/content/worlds";
import type { GameLevel } from "@/game/level";

const steps = [
  { title: "Read the problem", body: "See what changed, what's at stake and this month's cash from sales." },
  { title: "Build the flow", body: "Start empty. Tap ＋ Add on each part of the flow and pick what goes there, down to Postgres or Nginx. It only works in the right place." },
  { title: "Survive the waves", body: "Traffic, attackers, crashes and bad deploys hit your system. Watch it hold or break." },
  { title: "Pass the review", body: "Forget security, logs or alerts and the reviewer fails you. Then three quick questions." },
];

const mapLevel = (level: GameLevel) => ({
  id: level.id,
  title: level.title,
  teaches: level.teaches,
  boss: level.boss,
  badge: levelBadge(level),
  label: levelName(level),
  ...(level.engine === "story" ? { chapter: level.chapter } : {}),
});

export default function Home() {
  const map: MapWorld[] = worlds.map((world) => ({
    number: world.number,
    name: world.name,
    tagline: world.tagline,
    coming: world.coming,
    kicker: world.number === STORY_WORLD ? "Then build" : undefined,
    chapters: world.chapters,
    levels: world.levels.map(mapLevel),
  }));
  const story = map.filter((world) => world.number === STORY_WORLD);
  const practice = map.filter((world) => world.number !== STORY_WORLD);
  const playable = levels.map(mapLevel);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2 pt-4">
        <p className="text-[13px] font-medium text-emerald-400">System design, played</p>
        <h1 className="text-4xl font-bold tracking-tight text-gray-50">Learned Today</h1>
        <p className="text-[17px] leading-relaxed text-gray-300">
          Build one company&apos;s system, from a single server on launch day to many services under real traffic.
        </p>
      </header>

      <div className="flex flex-col divide-y divide-white/10 overflow-hidden rounded-2xl bg-white/[0.06]">
        <LayersCard />
        <NextUp levels={playable} />
      </div>
      <ProgressSummary ids={playable.map((level) => level.id)} />

      <section className="flex flex-col gap-3">
        <h2 className="px-1 text-xl font-semibold tracking-tight text-gray-50">How a level works</h2>
        <ol className="flex flex-col divide-y divide-white/10 overflow-hidden rounded-2xl bg-white/[0.06]">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-3 px-4 py-3">
              <span className="font-mono text-[13px] text-amber-300">{index + 1}</span>
              <span className="flex flex-col">
                <span className="text-[15px] font-medium text-gray-50">{step.title}</span>
                <span className="text-[13px] text-gray-400">{step.body}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="px-1 text-[13px] text-gray-400">
          New to a term like L4 load balancer, 401 or mTLS? Every level explains its words, and the{" "}
          <Link href="/glossary" className="text-emerald-400 underline underline-offset-2">
            glossary
          </Link>{" "}
          has them all.
        </p>
      </section>

      <WorldMap worlds={story} />
      <WorldMap
        worlds={practice}
        heading="Practice worlds"
        note="One topic each, like interview drills. The first level of every world is open."
      />
    </div>
  );
}
