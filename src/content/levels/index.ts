import { parseLevel, type Level } from "@/engine/level";
import infraBadDeploy from "./infra-bad-deploy.json";
import infraCacheStampede from "./infra-cache-stampede.json";
import infraCascadingFailure from "./infra-cascading-failure.json";
import infraDiskFull from "./infra-disk-full.json";
import infraMemoryLeak from "./infra-memory-leak.json";
import infraQueueBacklog from "./infra-queue-backlog.json";
import infraRegionOutage from "./infra-region-outage.json";
import infraSlowQuery from "./infra-slow-query.json";

// Each playable level is a JSON file in this folder, imported and listed here.
// Parsing at import time means a broken level fails the build and the tests.
const files: unknown[] = [
  infraDiskFull,
  infraMemoryLeak,
  infraBadDeploy,
  infraSlowQuery,
  infraCacheStampede,
  infraQueueBacklog,
  infraCascadingFailure,
  infraRegionOutage,
];

export const levels: Level[] = files.map(parseLevel);

export function getLevel(id: string): Level | undefined {
  return levels.find((level) => level.id === id);
}
