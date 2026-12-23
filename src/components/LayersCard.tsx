"use client";

import Link from "next/link";
import { useLayersDone } from "@/lib/layers";

/** The way in: the seven layers before the first board, with a tick once you've done them. */
export function LayersCard({ compact = false }: { compact?: boolean }) {
  const done = useLayersDone();
  if (compact && done) return null;
  return (
    <Link
      href="/layers"
      className={`flex items-center justify-between gap-3 px-4 py-3 active:bg-white/10 ${compact ? "rounded-2xl bg-amber-300/10" : ""}`}
      data-testid="layers-card"
    >
      <span className="flex min-w-0 flex-col">
        <span className={`text-[13px] font-medium ${done ? "text-emerald-300" : "text-amber-300"}`}>{done ? "Foundation done" : "Start here"}</span>
        <span className="text-[17px] font-semibold text-gray-50">How a request travels: the 7 layers</span>
        <span className="text-[13px] text-gray-400">
          {compact ? "New to networking? Five minutes on the layers first makes every board make sense." : "From the app you tap down to light in a cable, and back up."}
        </span>
      </span>
      <span aria-hidden="true" className="text-xl text-gray-500">
        {done ? "✓" : "›"}
      </span>
    </Link>
  );
}
