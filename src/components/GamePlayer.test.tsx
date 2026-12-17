// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLevel } from "@/content/worlds";
import { GamePlayer } from "./GamePlayer";

const KEY = "learned-today:progress:v1";

beforeEach(() => {
  vi.useFakeTimers();
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const playOut = () => {
  for (let i = 0; i < 40; i++) act(() => void vi.advanceTimersByTime(200));
};
const unlockAll = () =>
  window.localStorage.setItem(
    KEY,
    JSON.stringify({ version: 2, best: Object.fromEntries(["1-1", "1-2", "1-3", "1-4", "1-5", "2-1"].map((id) => [id, { best: 90, stars: 3 }])), runs: [] }),
  );

function answerQuiz(id: string, rightAnswers: boolean[]) {
  const level = getLevel(id)!;
  level.quiz.forEach((question, i) => {
    const option = rightAnswers[i] ? question.options.find((o) => o.correct)! : question.options.find((o) => !o.correct)!;
    click(option.text);
    if (i + 1 < level.quiz.length) click("Next question");
  });
}

describe("GamePlayer", () => {
  it("opens on the interviewer's prompt, the goals and the waves ahead", () => {
    const level = getLevel("1-1")!;
    render(<GamePlayer level={level} />);
    expect(screen.getByRole("heading", { level: 1, name: "Link shortener" })).toBeTruthy();
    expect(screen.getByText(`“${level.prompt}”`)).toBeTruthy();
    expect(screen.getByText("p95 under 120 ms")).toBeTruthy();
    expect(screen.getByText(/Survive 2 waves/)).toBeTruthy();
    expect(screen.getByText("🏁 Quiz")).toBeTruthy();
  });

  it("plays 1-1 on the board: two waves, a socket, then the quiz", () => {
    const level = getLevel("1-1")!;
    render(<GamePlayer level={level} />);
    click("Start wave 1 ▶");
    expect(screen.getByText("Wave 1").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByTestId("coins").textContent).toBe("$850");

    // Tapping parts places them on the board and spends coins.
    // The level starts with a load balancer and two servers, so there's room to spare.
    for (let i = 0; i < 4; i++) click("Add Server");
    click("Add Cache");
    click("Add Read replica");
    expect(screen.getByTestId("coins").textContent).toBe("$220");
    expect(screen.queryByRole("button", { name: "Add Load balancer" })).toBeNull();
    expect(screen.getByTestId("tier-app").textContent).toContain("Server");

    click("Run wave 1 ▶");
    playOut();
    expect(screen.getByText("✅ Wave 1 held!")).toBeTruthy();
    click("Next: wave 2 ▶");

    // The twist opens a socket that has to be filled before the wave runs.
    expect(screen.getByText(level.waves[1].brief)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fill the ID generator socket first" }).hasAttribute("disabled")).toBe(true);
    click("ID generator socket");
    click("Choose ID blocks");
    expect(screen.getByRole("button", { name: "ID generator socket" }).textContent).toContain("ID blocks");
    click("Run wave 2 ▶");
    playOut();
    expect(screen.getByText("✅ Wave 2 held!")).toBeTruthy();
    expect(screen.getByText(/Right call/)).toBeTruthy();
    click("On to the quiz 🏁");

    answerQuiz("1-1", [true, true, true]);
    click("Clear the level 🏁");
    expect(screen.getByText("Level clear!")).toBeTruthy();
    expect(screen.getByTestId("total").textContent).toBe("100 / 100");
    expect(screen.getByLabelText("3 of 3 stars")).toBeTruthy();
    const saved = JSON.parse(window.localStorage.getItem(KEY)!);
    expect(saved.best["1-1"]).toMatchObject({ best: 100, stars: 3 });
  });

  it("shows where it broke and marks the broken choice in the socket", () => {
    unlockAll();
    const level = getLevel("2-2")!;
    render(<GamePlayer level={level} />);
    click("Start wave 1 ▶");
    click("Release socket");
    click("Choose All at once");
    click("Run wave 1 ▶");
    playOut();
    expect(screen.getByText("💥 Down at 0:08")).toBeTruthy();
    expect(screen.getByText(/left 0 capacity/)).toBeTruthy();
    expect(screen.getByText(/Your release, All at once:/)).toBeTruthy();
    click("Fix it and retry");
    click("Release socket");
    expect(screen.getByRole("button", { name: "Choose All at once" }).textContent).toContain("Broke:");
    click("Choose Canary");
    click("Run wave 1 ▶");
    playOut();
    expect(screen.getByText("✅ Wave 1 held!")).toBeTruthy();
  });

  it("makes you retake a quiz you didn't pass, and scores the first try", () => {
    unlockAll();
    const level = getLevel("2-2")!;
    render(<GamePlayer level={level} />);
    click("Start wave 1 ▶");
    click("Release socket");
    click("Choose Canary");
    for (const wave of [1, 2]) {
      click(`Run wave ${wave} ▶`);
      playOut();
      click(wave === 1 ? "Next: wave 2 ▶" : "On to the quiz 🏁");
    }
    answerQuiz("2-2", [true, false, false]);
    expect(screen.getByText(/You got 1 of 3/)).toBeTruthy();
    click("Try the quiz again");
    answerQuiz("2-2", [true, true, true]);
    click("Clear the level 🏁");
    // 60 for waves held first time, plus 1 of 3 on the first quiz try.
    expect(screen.getByTestId("total").textContent).toBe("73 / 100");
  });

  it("keeps a level locked until the one before it is cleared", () => {
    render(<GamePlayer level={getLevel("2-2")!} />);
    expect(screen.getByRole("heading", { name: "Level 2-2 is locked" })).toBeTruthy();
    expect(screen.getByRole("link", { name: `Play 2-1: ${getLevel("2-1")!.title}` })).toBeTruthy();
  });

  it("opens the first level of a world without clearing the world before it", () => {
    render(<GamePlayer level={getLevel("4-1")!} />);
    expect(screen.queryByRole("heading", { name: "Level 4-1 is locked" })).toBeNull();
  });
});
