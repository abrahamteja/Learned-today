import type { Metadata } from "next";
import Link from "next/link";
import { LayersLesson } from "@/components/LayersLesson";

export const metadata: Metadata = { title: "How a request travels: the 7 layers · Learned Today" };

export default function LayersPage() {
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <Link href="/" className="text-sm text-emerald-400">
          ← Home
        </Link>
        <p className="font-mono text-xs uppercase tracking-widest text-amber-300">Start here · about 5 minutes</p>
        <h1 className="text-3xl font-semibold">How a request travels</h1>
        <p className="text-sm text-gray-300">
          Before you build a system, see what happens when a customer taps a link. The request goes down seven layers on their phone, across the
          internet as light and radio, and back up seven layers on your server. Engineers call this the OSI model.
        </p>
      </header>
      <LayersLesson />
    </div>
  );
}
