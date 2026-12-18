// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WorldMap } from "./Progress";

beforeEach(() => {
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

afterEach(cleanup);

const level = (id: string) => ({ id, title: `Level ${id}`, teaches: "Things" });
const worlds = [
  { number: 1, name: "One", tagline: "First", levels: [level("1-1"), level("1-2")], coming: [] },
  { number: 2, name: "Two", tagline: "Second", levels: [level("2-1"), level("2-2")], coming: [] },
];

describe("WorldMap", () => {
  it("opens the first level of every world on a fresh start", () => {
    render(<WorldMap worlds={worlds} />);
    expect(screen.getByText("1-1")).toBeTruthy();
    expect(screen.getByText("2-1")).toBeTruthy();
    expect(screen.queryByText("1-2")).toBeNull();
    expect(screen.queryByText("2-2")).toBeNull();
    expect(screen.getAllByText("🔒")).toHaveLength(2);
  });

  it("shows story levels by number under their chapters", () => {
    const story = {
      number: 0,
      name: "Story mode",
      tagline: "Grow one company",
      kicker: "Start here",
      chapters: [{ number: 1, name: "The garage", tagline: "One server" }],
      levels: [
        { ...level("story-1"), badge: "1", chapter: 1 },
        { ...level("story-2"), badge: "2", chapter: 1 },
      ],
      coming: [],
    };
    render(<WorldMap worlds={[story]} />);
    expect(screen.getByText("Start here")).toBeTruthy();
    expect(screen.getByText("Chapter 1 · The garage")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.queryByText("story-1")).toBeNull();
    expect(screen.getAllByText("🔒")).toHaveLength(1);
  });
});
