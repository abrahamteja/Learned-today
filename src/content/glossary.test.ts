import { describe, expect, it } from "vitest";
import { connectionOf, homeRow, rowLabel } from "@/game/canvas";
import { kitFor } from "@/game/play";
import { glossary, getTerm, termsIn } from "./glossary";
import { cluesFor, levelTerms, partTerms, slotTerms } from "./hints";
import { levels } from "./worlds";
import { parBuilds } from "./worlds/par-builds";

describe("glossary", () => {
  it("has unique ids and fills every field", () => {
    expect(new Set(glossary.map((t) => t.id)).size).toBe(glossary.length);
    for (const t of glossary) {
      for (const text of [t.term, t.what, t.like, t.when]) expect(text.trim().length, t.id).toBeGreaterThan(0);
      expect(t.what.length, t.id).toBeLessThan(300);
    }
  });

  it("explains the status codes and layers players ask about", () => {
    expect(termsIn("A 401 Unauthorized came back").map((t) => t.id)).toContain("401-403");
    expect(termsIn("301 Moved Permanently").map((t) => t.id)).toContain("301-302");
    expect(termsIn("an L4 load balancer").map((t) => t.id)).toEqual(expect.arrayContaining(["load-balancer", "l4-l7"]));
    expect(termsIn("We kept 300 employees and 500 questions").map((t) => t.id)).not.toContain("status-codes");
    expect(getTerm("mtls")?.term).toBe("mTLS and service mesh");
  });
});

describe("hints", () => {
  for (const level of levels) {
    describe(`${level.id} ${level.title}`, () => {
      it("explains every part on its board and has a list of terms", () => {
        const kit = kitFor(level);
        for (const part of Object.values(kit.parts)) expect(partTerms(part).length, part.name).toBeGreaterThan(0);
        expect(levelTerms(level).length).toBeGreaterThanOrEqual(5);
      });

      it("explains the words in its sockets", () => {
        const explained = level.slots.filter((slot) => slotTerms(slot).length > 0);
        expect(explained.length).toBeGreaterThanOrEqual(Math.min(1, level.slots.length));
      });

      it("gives clues that match its leanest build", () => {
        const [first, second] = cluesFor(level);
        const kit = kitFor(level);
        for (const [id, count] of Object.entries(parBuilds[level.id])) {
          const link = level.engine === "story" ? connectionOf(id) : undefined;
          expect(second).toContain(link ? `${link.on} on the ${link.label.toLowerCase()}` : `${kit.parts[id].name} ×${count}`);
          // Story clues name the part of the flow where each part goes, or the connection it's set on; the practice worlds name their tiers.
          const where = link
            ? link.label.toLowerCase()
            : level.engine === "story"
              ? rowLabel(homeRow(id))
              : kit.tiers.find((t) => t.id === kit.parts[id].tier)!.label;
          expect(first).toContain(where);
        }
      });
    });
  }
});
