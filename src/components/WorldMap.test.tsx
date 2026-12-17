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
});
