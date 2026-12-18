import { buildStory } from "./build";
import { chapter1 } from "./chapter-1";
import { chapter2 } from "./chapter-2";
import { chapter3 } from "./chapter-3";
import { chapter4 } from "./chapter-4";
import { chapter5 } from "./chapter-5";

export const chapters = [
  { number: 1, name: "The garage", tagline: "One server and one database, then the basics every real site needs" },
  { number: 2, name: "The first hit", tagline: "Real traffic, real attackers, and work that can't keep customers waiting" },
  { number: 3, name: "The growing team", tagline: "Safe deploys, numbers for the business, and your first service" },
  { number: 4, name: "Microservices", tagline: "Many services calling each other, and every new way that can fail" },
  { number: 5, name: "A real company", tagline: "Sharding, the busiest day of the year, a dark region, and one long day" },
];

/** Story mode: one company, from launch day on one server to many services. */
export const storyLevels = buildStory([...chapter1, ...chapter2, ...chapter3, ...chapter4, ...chapter5]);
