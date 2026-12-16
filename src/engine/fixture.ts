import type { LevelInput } from "./level";

/** A small, complete level used by the engine tests. Not shown in the game. */
export const fixtureLevel: LevelInput = {
  id: "test-disk-full",
  zone: "infra",
  tier: "novice",
  title: "Disk full (test)",
  alert: { title: "Disk 98% full on api-1", severity: "high", summary: "Writes are starting to fail." },
  briefing: "api-1 is a single server that runs the API and writes its logs to local disk.",
  startingHealth: 60,
  healthLossPerMinute: 2,
  parMinutes: 10,
  clues: [
    {
      id: "disk-graph",
      kind: "metric",
      title: "Disk usage, last 24h",
      lines: ["Climbs 2% an hour, steady"],
      minutes: 2,
      insight: "A steady climb means something keeps writing, so cleaning up once won't last.",
    },
    {
      id: "big-files",
      kind: "shell",
      title: "Largest files",
      command: "du -ah /var | sort -h | tail -1",
      lines: ["41G  /var/log/app.log"],
      minutes: 3,
      insight: "One log file is most of the disk.",
    },
  ],
  actions: [
    { id: "restart", label: "Restart the server", minutes: 4, outcome: "nothing", health: 0, feedback: "It comes back and the disk is still full.", why: "A restart doesn't delete files." },
    { id: "delete-db", label: "Delete the database files", minutes: 1, outcome: "harms", health: -50, feedback: "You freed space by deleting customer data.", why: "Never free space by deleting data you can't get back." },
    { id: "rotate-logs", label: "Rotate and compress the logs", minutes: 3, outcome: "fixes", health: 40, feedback: "Disk drops to 35%.", why: "Rotation caps how much log is kept." },
  ],
  diagnosis: {
    question: "What filled the disk?",
    options: [
      { id: "logs", text: "The app log grew without limit", correct: true, why: "du shows one 41 GB log file." },
      { id: "db", text: "The database grew", why: "The database isn't in the largest files." },
      { id: "tmp", text: "Temporary files piled up", why: "Nothing in /tmp shows up." },
    ],
  },
  prevention: {
    question: "Pick the two changes that stop this happening again.",
    pick: 2,
    options: [
      { id: "rotate", text: "Rotate and compress logs daily", correct: true, why: "Caps the log size." },
      { id: "alert-rate", text: "Alert on how fast the disk is filling", correct: true, why: "Warns you days early." },
      { id: "bigger-disk", text: "Buy a bigger disk", why: "It fills up again, just later." },
    ],
  },
  rootCause: { summary: "Logs were never rotated.", keyPoints: ["app log grew without limit", "log rotation was missing"] },
  concepts: [{ term: "Log rotation", body: "Closing the current log file on a schedule, compressing old ones and deleting the oldest." }],
  commands: [{ command: "df -h", does: "Shows how full each disk is." }],
  lesson: "Rotate logs and alert on disk growth, not just on a full disk.",
};
