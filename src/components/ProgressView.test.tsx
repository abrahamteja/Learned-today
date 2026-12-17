// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EMPTY_PROGRESS, exportCode, recordRun } from "@/lib/progress-core";
import { saveResult } from "@/lib/progress";
import { ProgressView } from "./ProgressView";

const KEY = "learned-today:progress:v1";
const levels = [
  { id: "infra-disk-full", title: "Disk full at 3 AM", zoneName: "Infrastructure" },
  { id: "infra-memory-leak", title: "The slow climb", zoneName: "Infrastructure" },
];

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

describe("ProgressView", () => {
  it("invites a first level when nothing is saved", () => {
    render(<ProgressView levels={levels} />);
    expect(screen.getByText("0 / 6")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Play the first level" })).toBeTruthy();
  });

  it("shows the streak, stars and recent runs", () => {
    saveResult("infra-disk-full", { total: 100, stars: 3, resolved: 30 }, new Date(Date.now() - 86_400_000));
    saveResult("infra-memory-leak", { total: 40, stars: 0, resolved: 0 });
    render(<ProgressView levels={levels} />);
    expect(screen.getByText("2 days")).toBeTruthy();
    expect(screen.getByText("You learned something today")).toBeTruthy();
    expect(screen.getByText("3 / 6")).toBeTruthy();
    expect(screen.getByText("2 / 2")).toBeTruthy();
    expect(screen.getByLabelText("40 points, 0 of 3 stars")).toBeTruthy();
    expect(screen.getByText(/System down/)).toBeTruthy();
  });

  it("restores a backup code by merging, keeping the better score", () => {
    saveResult("infra-disk-full", { total: 70, stars: 1, resolved: 30 });
    const other = recordRun(EMPTY_PROGRESS, {
      levelId: "infra-disk-full",
      at: "2026-12-01T12:00:00.000Z",
      total: 95,
      stars: 3,
      resolved: true,
    });
    render(<ProgressView levels={levels} />);

    fireEvent.change(screen.getByLabelText("Paste a backup code"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Restore from code" }));
    expect(screen.getByRole("status").textContent).toBe("That isn't a Learned Today backup code.");

    fireEvent.change(screen.getByLabelText("Paste a backup code"), { target: { value: exportCode(other) } });
    act(() => fireEvent.click(screen.getByRole("button", { name: "Restore from code" })));
    const saved = JSON.parse(window.localStorage.getItem(KEY)!);
    expect(saved.best["infra-disk-full"]).toEqual({ best: 95, stars: 3 });
    expect(saved.runs).toHaveLength(2);
    expect(screen.getByText("3 / 6")).toBeTruthy();
  });
});
