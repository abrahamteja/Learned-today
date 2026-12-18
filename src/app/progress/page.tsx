import type { Metadata } from "next";
import Link from "next/link";
import { ProgressView } from "@/components/ProgressView";
import { levelName, levels as allLevels, placeName } from "@/content/worlds";

export const metadata: Metadata = { title: "Your progress · Learned Today" };

export default function ProgressPage() {
  const levels = allLevels.map((level) => ({ id: level.id, title: `${levelName(level)}: ${level.title}`, zoneName: placeName(level.world) }));

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <Link href="/" className="text-sm text-emerald-400">
          ← Home
        </Link>
        <h1 className="text-3xl font-semibold">Your progress</h1>
        <p className="text-sm text-gray-400">Saved on this device. Copy a backup code to carry it to another one.</p>
      </header>
      <ProgressView levels={levels} />
    </div>
  );
}
