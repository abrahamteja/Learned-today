import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GamePlayer } from "@/components/GamePlayer";
import { getLevel, levelName, levels, nextLevel } from "@/content/worlds";

export function generateStaticParams() {
  return levels.map((level) => ({ level: level.id }));
}

export async function generateMetadata({ params }: PageProps<"/play/[level]">): Promise<Metadata> {
  const { level: id } = await params;
  const level = getLevel(id);
  return { title: level ? `${levelName(level)}: ${level.title} · Learned Today` : "Learned Today" };
}

export default async function PlayPage({ params }: PageProps<"/play/[level]">) {
  const { level: id } = await params;
  const level = getLevel(id);
  if (!level) notFound();
  const next = nextLevel(level.id);
  return <GamePlayer level={level} next={next && { id: next.id, title: next.title, world: next.world, label: levelName(next) }} />;
}
