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
      className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
        done ? "border-emerald-400/40 bg-emerald-400/5" : "border-amber-300/60 bg-amber-300/10"
      }`}
      data-testid="layers-card"
    >
      <span className="flex flex-col">
        <span className="font-mono text-[11px] uppercase tracking-widest text-amber-300">{done ? "Foundation done" : "Start here"}</span>
        <span className="font-medium text-gray-50">How a request travels: the 7 layers</span>
        <span className="text-xs text-gray-300">
          {compact ? "New to networking? Five minutes on the layers first makes every board make sense." : "From the app you tap down to light in a cable, and back up on the server."}
        </span>
      </span>
      <span aria-hidden="true" className="text-xl">
        {done ? "✅" : "▶"}
      </span>
    </Link>
  );
}
