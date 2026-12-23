// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LAYERS, LAYERS_KEY, LAYER_QUIZ } from "@/content/layers";
import { termsIn } from "@/content/glossary";
import { LayersCard } from "./LayersCard";
import { LayersLesson } from "./LayersLesson";

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
  });
});

afterEach(cleanup);

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("the seven layers", () => {
  it("runs from application down to physical, each with an example from the game", () => {
    expect(LAYERS.map((l) => l.number)).toEqual([7, 6, 5, 4, 3, 2, 1]);
    for (const layer of LAYERS) {
      expect(layer.examples.length, layer.name).toBeGreaterThan(0);
      expect(layer.inGame.length, layer.name).toBeGreaterThan(10);
    }
    for (const q of LAYER_QUIZ) expect(LAYERS.some((l) => l.number === q.layer), q.thing).toBe(true);
    expect(termsIn("the OSI model").map((t) => t.id)).toContain("osi");
  });

  it("wraps the request one layer at a time, then checks you can place six things", () => {
    render(<LayersLesson />);
    expect(screen.getByRole("heading", { name: "7. Application" })).toBeTruthy();
    expect(screen.getByTestId("packet").textContent).toBe("GET /plants");
    click("Down to layer 6 ↓");
    expect(screen.getByTestId("packet").textContent).toBe("🔒 TLSGET /plants");
    for (const n of [5, 4, 3, 2, 1]) click(`Down to layer ${n} ↓`);
    expect(screen.getByRole("heading", { name: "1. Physical" })).toBeTruthy();
    expect(screen.getByTestId("packet").textContent).toMatch(/^0101…Ethernet frameIP → 203\.0\.113\.10TCP :443/);
    click("Send it to Rootcart ➜");
    expect(screen.getByText(/runs backwards/)).toBeTruthy();
    click("Check what you know");
    LAYER_QUIZ.forEach((q, i) => {
      const layer = LAYERS.find((l) => l.number === q.layer)!;
      click(`Layer ${layer.number}, ${layer.name}`);
      expect(screen.getByText(/^Right\./)).toBeTruthy();
      click(i + 1 < LAYER_QUIZ.length ? "Next" : "Finish");
    });
    expect(screen.getByText(`✅ You placed ${LAYER_QUIZ.length} of ${LAYER_QUIZ.length} on the right layer`)).toBeTruthy();
    expect(window.localStorage.getItem(LAYERS_KEY)).toBe("done");
    expect(screen.getByRole("link", { name: "Start story mode ▶" }).getAttribute("href")).toBe("/play/story-1");
  });

  it("says which layer it is when you pick the wrong one", () => {
    render(<LayersLesson />);
    for (const n of [6, 5, 4, 3, 2, 1]) click(`Down to layer ${n} ↓`);
    click("Send it to Rootcart ➜");
    click("Check what you know");
    click("Layer 7, Application");
    expect(within(screen.getByLabelText("Which layer?")).getByText(/^It's layer 4\./)).toBeTruthy();
  });

  it("points newcomers to the layers until they've done them", () => {
    const { unmount } = render(<LayersCard compact />);
    expect(screen.getByTestId("layers-card").textContent).toMatch(/Start here/);
    unmount();
    window.localStorage.setItem(LAYERS_KEY, "done");
    render(<LayersCard compact />);
    expect(screen.queryByTestId("layers-card")).toBeNull();
    cleanup();
    render(<LayersCard />);
    expect(screen.getByTestId("layers-card").textContent).toMatch(/Foundation done/);
  });
});
