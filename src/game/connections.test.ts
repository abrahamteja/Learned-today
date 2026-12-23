import { describe, expect, it } from "vitest";
import { storyLevels } from "@/content/story";
import { parBuilds } from "@/content/worlds/par-builds";
import { CONNECTIONS, LINK_PARTS, boardOf, carryOver, partsIn, secure, unplace, wireBoard } from "./canvas";
import { runWave } from "./play";
import { storyKit } from "./story-kit";

const level1 = storyLevels[0];
const right = Object.fromEntries(level1.slots.map((s) => [s.id, s.options.find((o) => o.correct)!.id]));

describe("security on a connection", () => {
  it("sets HTTPS on the customer connection and mTLS between services", () => {
    expect(CONNECTIONS.map((c) => [c.id, c.part, c.on])).toEqual([
      ["customer", "tls", "HTTPS"],
      ["services", "mesh", "mTLS"],
    ]);
    expect(LINK_PARTS).toEqual(["tls", "mesh"]);
  });

  it("never shows it as a box in a row", () => {
    const canvas = boardOf(parBuilds[level1.id]);
    expect(canvas.counts.tls).toBe(1);
    for (const row of ["edge", "entry"]) expect(partsIn(storyKit, canvas, row)).not.toContain("tls");
  });

  it("turns on and off, and launch day fails the reviewer without HTTPS", () => {
    const built = boardOf(parBuilds[level1.id]);
    const plain = secure(built, "customer", false);
    expect(plain.counts.tls).toBeUndefined();
    const run = runWave(level1, { bought: {}, choices: right, canvas: plain }, 0);
    expect(run.passed).toBe(false);
    expect(run.cause).toBe("Reviewer: customers send passwords and card numbers in plain text. Turn on HTTPS on the customer connection.");
    const back = secure(plain, "customer", true);
    expect(back.counts.tls).toBe(1);
    expect(runWave(level1, { bought: {}, choices: right, canvas: back }, 0).passed).toBe(true);
    // Turning it on twice changes nothing.
    expect(secure(back, "customer", true)).toBe(back);
  });

  it("frees the monthly bill when you turn off HTTPS you already had", () => {
    const owned = carryOver(boardOf(parBuilds[level1.id]));
    const off = secure(owned, "customer", false);
    expect(off.counts.tls).toBeUndefined();
    expect(off.owned.tls).toBeUndefined();
  });

  it("says HTTPS needs something customers connect to", () => {
    const wiring = wireBoard(storyKit, unplace(boardOf(parBuilds[level1.id]), "server"));
    expect(wiring.loose.tls).toBe("it needs something customers connect to, like a load balancer or an app server.");
  });
});
