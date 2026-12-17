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
  for (let i = 0; i < 60; i++) act(() => void vi.advanceTimersByTime(200));
};

describe("BuildPlayer", () => {
  it("shows the brief, the goal and the parts tray", () => {
    render(<BuildPlayer level={level} next={{ id: "1-2", title: "Hot product page" }} />);
    expect(screen.getByRole("heading", { level: 1, name: "Launch day" })).toBeTruthy();
    expect(screen.getByText(level.brief)).toBeTruthy();
    expect(screen.getByTestId("spent").textContent).toBe("$0 / $500");
    expect(screen.getByRole("button", { name: /Load balancer/ })).toBeTruthy();
  });

  it("adds and removes parts, but not the ones the level gave you", () => {
    render(<BuildPlayer level={level} />);
    click(/^Server/);
    click(/^Load balancer/);
    expect(screen.getByTestId("spent").textContent).toBe("$150 / $500");
    expect(screen.getAllByRole("button", { name: "Remove Server" })).toHaveLength(1);
    click("Remove Server");
    expect(screen.getByTestId("spent").textContent).toBe("$50 / $500");
  });

  it("goes down without a load balancer and explains why", () => {
    render(<BuildPlayer level={level} />);
    click(/^Server/);
    click(/^Server/);
    click(/Run traffic/);
    playOut();
    expect(screen.getByText(/System down at 0:00/)).toBeTruthy();
    expect(screen.getByText(/no load balancer every user lands on the same one/)).toBeTruthy();
    click("Fix your build");
    expect(screen.getByTestId("spent").textContent).toBe("$200 / $500");
  });

  it("survives the crash, asks the interviewer's question, and saves three stars", () => {
    render(<BuildPlayer level={level} next={{ id: "1-2", title: "Hot product page" }} />);
    click(/^Load balancer/);
    for (let i = 0; i < 3; i++) click(/^Server/);
    click(/Run traffic/);
    for (let i = 0; i < 18; i++) act(() => void vi.advanceTimersByTime(140));
    expect(screen.getByText("A server crashed!")).toBeTruthy();
    playOut();
    expect(screen.getByText("It held!")).toBeTruthy();
    click(/health checks/);
    expect(screen.getByText("Level clear")).toBeTruthy();
    expect(screen.getByLabelText("3 of 3 stars")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Next: 1-2 Hot product page" }).getAttribute("href")).toBe("/play/1-2");
    const saved = JSON.parse(window.localStorage.getItem(KEY)!);
    expect(saved.best["1-1"]).toEqual({ best: 100, stars: 3 });
  });

  it("keeps a level locked until the one before is cleared", () => {
    render(<BuildPlayer level={getLevel("1-2")!} />);
    expect(screen.getByRole("heading", { name: "Level 1-2 is locked" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Play 1-1: Launch day" })).toBeTruthy();
  });
});
