// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getLevel } from "@/content/levels";
import { IncidentPlayer } from "./IncidentPlayer";

const level = getLevel("infra-disk-full")!;

// A fresh in-memory localStorage for each test. Some Node versions shadow jsdom's own.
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
  window.scrollTo = () => {};
});

afterEach(cleanup);

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("IncidentPlayer", () => {
  it("shows the alert, the briefing, full health and no time spent", () => {
    render(<IncidentPlayer level={level} />);
    expect(screen.getByRole("heading", { level: 1, name: "api-1: disk 97% full" })).toBeTruthy();
    expect(screen.getByText(level.briefing)).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("60");
    expect(screen.getByTestId("elapsed").textContent).toBe("0 min");
  });

  it("reveals a clue with its command, charges its time, and explains it on request", () => {
    render(<IncidentPlayer level={level} />);
    click(/API settings/);
    expect(screen.getByText(/LOG_LEVEL=debug/)).toBeTruthy();
    expect(screen.getByText(/\$ cat \/etc\/upload-api\/env/)).toBeTruthy();
    expect(screen.getByTestId("elapsed").textContent).toBe("1 min");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("58");
    expect(screen.queryByText(/Log levels filter how chatty/)).toBeNull();
    click("What does this tell me?");
    expect(screen.getByText(/Log levels filter how chatty/)).toBeTruthy();
    expect(screen.getByTestId("elapsed").textContent).toBe("1 min");
  });

  it("explains why a wrong move didn't work and disables it", () => {
    render(<IncidentPlayer level={level} />);
    const restart = screen.getByRole("button", { name: /Restart the upload API/ });
    fireEvent.click(restart);
    expect(screen.getByText("No effect")).toBeTruthy();
    expect(screen.getAllByText(/disk is still 97% full/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Files on disk stay exactly where they are/)).toBeTruthy();
    expect((restart as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks for the root cause and prevention before the score, then saves the result", () => {
    render(<IncidentPlayer level={level} next={{ id: "infra-memory-leak", title: "The slow climb" }} />);
    click(/Set LOG_LEVEL=info/);
    expect(screen.getByText("Stable after 4 min")).toBeTruthy();
    expect(screen.queryByText("Score")).toBeNull();

    const check = () => screen.getByRole("button", { name: /Check answer/ }) as HTMLButtonElement;
    expect(check().disabled).toBe(true);
    click(/Debug logging, switched on Dec 9/);
    click("Check answer");
    expect(screen.getByText("✓ Your pick, right")).toBeTruthy();

    click(/Alert when the disk is on course to fill/);
    click(/Turn on compress in logrotate/);
    click("Check answers");

    expect(screen.getByText("Score")).toBeTruthy();
    expect(screen.getByText("100")).toBeTruthy();
    expect(screen.getByLabelText("3 of 3 stars")).toBeTruthy();
    expect(screen.getByText(level.rootCause.summary)).toBeTruthy();
    expect(screen.getByText("Deleted but still open")).toBeTruthy();
    expect(screen.getByText(level.lesson)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Next: The slow climb" }).getAttribute("href")).toBe("/play/infra-memory-leak");
    const saved = JSON.parse(window.localStorage.getItem("learned-today:progress:v1")!);
    expect(saved.best).toEqual({ "infra-disk-full": { best: 100, stars: 3 } });
    expect(saved.runs).toHaveLength(1);
    expect(saved.runs[0]).toMatchObject({ levelId: "infra-disk-full", total: 100, stars: 3, resolved: true });

    click("Try again");
    expect(screen.getByRole("heading", { name: "Investigate" })).toBeTruthy();
  });

  it("marks a right fix by luck with a wrong diagnosis below three stars", () => {
    render(<IncidentPlayer level={level} />);
    click(/Set LOG_LEVEL=info/);
    click(/The Postgres database grew/);
    click("Check answer");
    expect(screen.getByText("✗ Your pick")).toBeTruthy();
    expect(screen.getByText("✓ Right answer")).toBeTruthy();
    click(/Ban debug logging/);
    click(/Give the server a 500 GB disk/);
    click("Check answers");
    expect(screen.getByLabelText("1 of 3 stars")).toBeTruthy();
  });

  it("shows the consequence of doing a step too early", () => {
    const outage = getLevel("infra-region-outage")!;
    render(<IncidentPlayer level={outage} />);
    click(/Promote the us-west-2 replica/);
    expect(screen.getByText("Made it worse")).toBeTruthy();
    expect(screen.getAllByText(/two primaries with different orders/).length).toBeGreaterThan(0);
  });
});
