// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLevel } from "@/content/worlds";
import { BuildPlayer } from "./BuildPlayer";

const KEY = "learned-today:progress:v1";
const level = getLevel("1-1")!;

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

function clarifyAndEstimate() {
  for (const q of level.clarify.questions.filter((q) => q.useful)) click(q.text);
  click("Ask the interviewer");
  click("Next: estimate");
  for (const estimate of level.estimates) click(estimate.options.find((o) => o.correct)!.text);
  click("Next: design it");
}

function buildSolution() {
  click(/^Load balancer/);
  for (let i = 0; i < 5; i++) click(/^Server/);
  click(/^Cache/);
  click(/^Read replica/);
}

describe("BuildPlayer", () => {
  it("opens with the interviewer's prompt and the clarify stage", () => {
    render(<BuildPlayer level={level} />);
    expect(screen.getByRole("heading", { level: 1, name: "Link shortener" })).toBeTruthy();
    expect(screen.getByText(level.prompt)).toBeTruthy();
    expect(screen.getByText("Clarify").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("button", { name: "Pick 3 more" }).hasAttribute("disabled")).toBe(true);
  });

  it("shows the interviewer's answers and flags weak questions", () => {
    render(<BuildPlayer level={level} />);
    const weak = level.clarify.questions.find((q) => !q.useful)!;
    const good = level.clarify.questions.filter((q) => q.useful);
    click(weak.text);
    click(good[0].text);
    click(good[1].text);
    click(good[2].text); // a fourth pick is ignored
    click("Ask the interviewer");
    expect(screen.getByText(`“${weak.answer}”`)).toBeTruthy();
    expect(screen.getByText(/2 of 3 were the questions that matter/)).toBeTruthy();
    expect(screen.getByText(/Worth asking:/)).toBeTruthy();
  });

  it("explains each estimate with the math", () => {
    render(<BuildPlayer level={level} />);
    for (const q of level.clarify.questions.filter((q) => q.useful)) click(q.text);
    click("Ask the interviewer");
    click("Next: estimate");
    click("About 46,000");
    expect(screen.getByText(/Not quite\. 2M links × 100 opens/)).toBeTruthy();
  });

  it("plays a whole interview and saves the scorecard", () => {
    render(<BuildPlayer level={level} next={{ id: "1-2", title: "Rate limiter" }} />);
    clarifyAndEstimate();

    // Design: no cache drowns the database.
    click(/^Load balancer/);
    for (let i = 0; i < 5; i++) click(/^Server/);
    click(/^Read replica/);
    click(/Run traffic/);
    playOut();
    expect(screen.getByText(/System down at 0:00/)).toBeTruthy();
    expect(screen.getByText(/can't keep up with reads/)).toBeTruthy();
    click("Fix your build");
    click(/^Cache/);
    expect(screen.getByTestId("spent").textContent).toBe("$780 / $850");
    click(/Run traffic/);
    playOut();
    expect(screen.getByText("It held!")).toBeTruthy();
    click("Next: deep dive");

    // Deep dive: the shared counter fails, the ID blocks hold.
    expect(screen.getByText(level.deepDive.twist)).toBeTruthy();
    click(level.deepDive.options[1].text);
    playOut();
    expect(screen.getByText(/Every write waits on the same locked row/)).toBeTruthy();
    click("Try again");
    click(level.deepDive.options[2].text);
    playOut();
    expect(screen.getByText("It held, for the right reason.")).toBeTruthy();
    click("Next: wrap-up");

    click(level.question.options[0].text);
    expect(screen.getByText("Level clear")).toBeTruthy();
    expect(screen.getByTestId("total").textContent).toBe("90 / 100");
    expect(screen.getByLabelText("3 of 3 stars")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Next: 1-2 Rate limiter" }).getAttribute("href")).toBe("/play/1-2");
    expect(JSON.parse(window.localStorage.getItem(KEY)!).best["1-1"]).toEqual({ best: 90, stars: 3 });
  });

  it("marks an approach that broke so you can pick another", () => {
    render(<BuildPlayer level={level} />);
    clarifyAndEstimate();
    buildSolution();
    click(/Run traffic/);
    playOut();
    click("Next: deep dive");
    click(level.deepDive.options[0].text);
    playOut();
    expect(screen.getByText(/It broke at 0:08/)).toBeTruthy();
    expect(screen.getByText(/can't keep up with writes: 1,292/)).toBeTruthy();
    click("Try again");
    expect(screen.getByText(/^Tried: Hashes collide/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Read replica/ })).toBeTruthy();
  });

  it("keeps a level locked until the one before is cleared", () => {
    render(<BuildPlayer level={getLevel("1-2")!} />);
    expect(screen.getByRole("heading", { name: "Level 1-2 is locked" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Play 1-1: Link shortener" })).toBeTruthy();
  });
});
