import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IncidentPlayer } from "@/components/IncidentPlayer";
import { getLevel, levels } from "@/content/levels";
import { nextPlayableLevel } from "@/content/zones";

export function generateStaticParams() {
  return levels.map((level) => ({ level: level.id }));
}

export async function generateMetadata({ params }: PageProps<"/play/[level]">): Promise<Metadata> {
  const { level: id } = await params;
  const level = getLevel(id);
  return { title: level ? `${level.title} · Learned Today` : "Learned Today" };
}

export default async function PlayPage({ params }: PageProps<"/play/[level]">) {
  const { level: id } = await params;
  const level = getLevel(id);
  if (!level) notFound();
  const next = nextPlayableLevel(level.id);
  return <IncidentPlayer level={level} next={next && { id: next.id, title: next.title }} />;
}
