import { buildStory } from "./build";
import { chapter1 } from "./chapter-1";
import { chapter2 } from "./chapter-2";
import { chapter3 } from "./chapter-3";
import { chapter4 } from "./chapter-4";
import { chapter5 } from "./chapter-5";

export const chapters = [
  { number: 1, name: "Foundations", tagline: "From one server to millions of users: DNS, load balancers, CDN, cache, replicas, queues, failover" },
  { number: 2, name: "Security, deep", tagline: "Bots, injection, card data, one front door, and trusting nothing inside" },
  { number: 3, name: "Data, deep", tagline: "Reports that don't slow the shop, and more writes than one database takes" },
  { number: 4, name: "Microservices", tagline: "Services calling services, events instead of calls, a database for each" },
  { number: 5, name: "A real company", tagline: "Fifty deploys a day, the busiest day of the year, a dark region, one long day" },
];

/** Story mode: one company, from launch day on one server to many services. */
export const storyLevels = buildStory([...chapter1, ...chapter2, ...chapter3, ...chapter4, ...chapter5]);

/** Every part story mode has offered up to this level, in the order they arrived, and which are new here. */
export function storyTray(number: number): { parts: string[]; fresh: string[] } {
  const parts: string[] = [];
  let fresh: string[] = [];
  for (const level of storyLevels) {
    if (level.number > number) break;
    const added = [...level.palette, ...level.waves.flatMap((w) => w.adds ?? [])].filter((id) => !parts.includes(id));
    parts.push(...added);
    if (level.number === number) fresh = added;
  }
  return { parts, fresh };
}
