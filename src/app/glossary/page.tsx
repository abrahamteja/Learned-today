import type { Metadata } from "next";
import Link from "next/link";
import { glossary, type Term } from "@/content/glossary";

export const metadata: Metadata = { title: "Glossary · Learned Today" };

const groups: { id: Term["group"]; name: string }[] = [
  { id: "Basics", name: "Basics" },
  { id: "Web", name: "Web scale" },
  { id: "DevOps", name: "DevOps" },
  { id: "Data", name: "Data engineering" },
  { id: "ML", name: "MLOps" },
  { id: "AI", name: "AI engineering" },
  { id: "Security", name: "Security" },
];

export default function GlossaryPage() {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <Link href="/" className="text-sm text-emerald-400">
          ← Home
        </Link>
        <h1 className="text-3xl font-semibold">Glossary</h1>
        <p className="text-sm text-gray-300">Every part and idea in the game, in plain words: what it is, what it&apos;s like, and when you&apos;d use it.</p>
      </header>
      {groups.map((group) => (
        <section key={group.id} className="flex flex-col gap-3" aria-label={group.name}>
          <h2 className="text-sm font-medium uppercase tracking-widest text-gray-400">{group.name}</h2>
          {glossary
            .filter((t) => t.group === group.id)
            .map((t) => (
              <article key={t.id} id={t.id} className="flex flex-col gap-1 rounded-xl border border-white/10 p-3">
                <h3 className="font-semibold text-gray-50">{t.term}</h3>
                <p className="text-sm text-gray-100">{t.what}</p>
                <p className="text-sm text-gray-300">
                  <span className="font-medium text-amber-200">Like: </span>
                  {t.like}
                </p>
                <p className="text-sm text-gray-300">
                  <span className="font-medium text-emerald-200">When: </span>
                  {t.when}
                </p>
              </article>
            ))}
        </section>
      ))}
    </div>
  );
}
