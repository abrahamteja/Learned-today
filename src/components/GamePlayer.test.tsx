// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
/** Open the parts picker on one part of the board, add a part, and close it. A part that comes in types adds its first one. */
const buy = (place: string, part: string, times = 1) => {
  click(`Add to ${place}`);
  const dialog = screen.getByRole("dialog", { name: `Add to ${place}` });
  for (let i = 0; i < times; i++) {
    const name = new RegExp(`^Add (another )?${part}(: .+)?$`);
    fireEvent.click(within(dialog).getAllByRole("button", { name })[0]);
  }
  click("Done");
};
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
    expect(screen.getByText("p95 under 130 ms")).toBeTruthy();
    expect(screen.getByText(/Survive 3 waves/)).toBeTruthy();
    expect(screen.getByText(/Par is \$550/)).toBeTruthy();
    expect(screen.getByText("🏁 Quiz")).toBeTruthy();
  });

  it("plays 1-1 on the board: three waves, two sockets, then the quiz", () => {
    const level = getLevel("1-1")!;
    render(<GamePlayer level={level} />);
    click("Start wave 1 ▶");
    expect(screen.getByText("Wave 1").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByTestId("coins").textContent).toBe("$690");

    // Tapping parts places them on the board and spends coins.
    // The level starts with a load balancer and two servers; the leanest build adds exactly these.
    buy("App", "Server", 3);
    buy("Cache", "Cache");
    buy("Database", "Read replica");
    expect(screen.getByTestId("coins").textContent).toBe("$160");
    expect(screen.queryByRole("button", { name: "Add L4 load balancer" })).toBeNull();
    expect(screen.getByTestId("tier-app").textContent).toContain("Server");

    click("Run wave 1 ▶");
    playOut();
    expect(screen.getByText("✅ Wave 1 held!")).toBeTruthy();
    // Every tier shows its numbers, so you can see how close each one is to full.
    expect(screen.getByTestId("meter-app").textContent).toBe("4,600 / 5,000 req/s · 250 / 300 conns");
    expect(screen.getByTestId("meter-data").textContent).toMatch(/^[\d,]+ \/ 2,000 queries\/s · [\d,]+ reads, 46 writes$/);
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
    click("Next: wave 3 ▶");

    // The finale: the cache restarts empty, and only coalescing misses keeps the database up.
    click("Cache misses socket");
    click("Choose Single flight");
    click("Run wave 3 ▶");
    playOut();
    expect(screen.getByText("✅ Wave 3 held!")).toBeTruthy();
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
    expect(screen.getAllByText(/left 0 capacity/).length).toBeGreaterThan(0);
    // The reason also sits on the part of the board that broke.
    expect(screen.getByTestId(/^broke-/).textContent).toMatch(/left 0 capacity/);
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
    for (const wave of [1, 2, 3]) {
      if (wave === 3) {
        click("Schema change socket");
        click("Choose Expand, then contract");
      }
      click(`Run wave ${wave} ▶`);
      playOut();
      click(wave < 3 ? `Next: wave ${wave + 1} ▶` : "On to the quiz 🏁");
    }
    answerQuiz("2-2", [true, false, false]);
    expect(screen.getByText(/You got 1 of 3/)).toBeTruthy();
    click("Try the quiz again");
    answerQuiz("2-2", [true, true, true]);
    click("Clear the level 🏁");
    // 50 for waves held first time, 20 for a build at par, plus 1 of 3 on the first quiz try.
    expect(screen.getByTestId("total").textContent).toBe("80 / 100");
    expect(screen.getByText("$60, as lean as it gets")).toBeTruthy();
  });

  it("plays Senior mode on a tighter budget, with no hints when it breaks", () => {
    unlockAll();
    const level = getLevel("2-2")!;
    render(<GamePlayer level={level} />);
    fireEvent.click(screen.getByRole("switch", { name: /Senior mode/ }));
    expect(screen.getByText("$70 to spend")).toBeTruthy();
    click("Start wave 1 ▶");
    expect(screen.getByTestId("coins").textContent).toBe("$70");
    click("Release socket");
    click("Choose All at once");
    click("Run wave 1 ▶");
    playOut();
    expect(screen.getByText("💥 Down at 0:08")).toBeTruthy();
    expect(screen.queryByText(/left 0 capacity/)).toBeNull();
    expect(screen.getByText(/Senior mode: no hints/)).toBeTruthy();
    click("Fix it and retry");
    // The board keeps the numbers from the second it went down.
    expect(screen.getByTestId("meter-fleet").textContent).toMatch(/^Last run: /);
    click("Release socket");
    expect(screen.getByRole("button", { name: "Choose All at once" }).textContent).not.toContain("Broke:");
    expect(screen.queryByRole("button", { name: /Get a clue/ })).toBeNull();
  });

  it("explains the words: level terms, parts and socket choices", () => {
    render(<GamePlayer level={getLevel("1-1")!} />);
    const terms = screen.getByLabelText("Terms in this level");
    fireEvent.click(within(terms).getByRole("button", { name: "L4 vs L7" }));
    const sheet = screen.getByRole("dialog", { name: "What is it?" });
    expect(within(sheet).getByText(/An L4 balancer only sees connections/)).toBeTruthy();
    click("Got it");
    expect(screen.queryByRole("dialog")).toBeNull();

    click("Start wave 1 ▶");
    click("Add to Database");
    click("What is Read replica?");
    expect(within(screen.getByRole("dialog", { name: "What is it?" })).getByRole("heading", { name: "Read replica" })).toBeTruthy();
    click("Got it");
  });

  it("explains the database types in the feed store socket", () => {
    unlockAll();
    render(<GamePlayer level={getLevel("1-3")!} />);
    click("Start wave 1 ▶");
    click("Feed store socket");
    click("ⓘ What do these mean?");
    const sheet = screen.getByRole("dialog");
    for (const name of ["SQL database", "Wide-column store", "Document database"]) expect(within(sheet).getByRole("heading", { name })).toBeTruthy();
  });

  it("gives two clues from the leanest build when you ask", () => {
    render(<GamePlayer level={getLevel("1-1")!} />);
    click("Start wave 1 ▶");
    expect(screen.queryByText(/Clue 1:/)).toBeNull();
    click("Stuck? Get a clue");
    expect(screen.getByText(/these tiers on the board: App, Cache and Database/)).toBeTruthy();
    click("Still stuck? Get clue 2");
    expect(screen.getByText(/Server ×3, Cache ×1 and Read replica ×1/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Get clue/ })).toBeNull();
  });

  it("keeps a level locked until the one before it is cleared", () => {
    render(<GamePlayer level={getLevel("2-2")!} />);
    expect(screen.getByRole("heading", { name: "Level 2-2 is locked" })).toBeTruthy();
    expect(screen.getByRole("link", { name: `Play Level 2-1: ${getLevel("2-1")!.title}` })).toBeTruthy();
  });

  it("opens the first level of a world without clearing the world before it", () => {
    render(<GamePlayer level={getLevel("4-1")!} />);
    expect(screen.queryByRole("heading", { name: "Level 4-1 is locked" })).toBeNull();
  });

  describe("story mode board", () => {
    const put = (part: string, row: string) => buy(row, part);
    const tapPart = (id: string) => fireEvent.click(screen.getByTestId(`part-${id}`));
    const https = () => {
      click("Customer connection: Plain HTTP");
      click(/^🔒 HTTPS/);
      click("Close connection settings");
    };
    const launchDay = () => {
      put("DNS", "Edge");
      https();
      put("App server", "Services");
      put("Database", "Database");
      put("Backups", "Database");
      put("Logging", "Operations");
      put("Alerts", "Operations");
    };

    it("starts on an empty board, with cash from sales", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      expect(screen.getByTestId("cash-note").textContent).toMatch(/This month.s sales: \$450\. That leaves \$450 to grow the system\./);
      click("Start wave 1 ▶");
      expect(screen.getByTestId("tier-edge").textContent).toMatch(/Empty/);
      expect(screen.queryByTestId("part-dns")).toBeNull();
      expect(screen.getByTestId("coins").textContent).toBe("$450");
    });

    it("puts a part wherever you tap in the flow, and says when it's in the wrong place", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      put("DNS", "Database");
      expect(screen.getByTestId("tier-db").contains(screen.getByTestId("part-dns"))).toBe(true);
      expect(screen.getByTestId("coins").textContent).toBe("$440");
      expect(screen.getByTestId("loose-note").textContent).toMatch(/1 not working/);
      // The reason sits on the row the part is in.
      expect(screen.getByTestId("problems-db").textContent).toMatch(/DNS: it does nothing in Database\. It belongs in Edge\./);
      tapPart("dns");
      click("Move");
      click("Move DNS to Edge");
      expect(screen.getByTestId("tier-edge").contains(screen.getByTestId("part-dns"))).toBe(true);
      expect(screen.queryByTestId("loose-note")).toBeNull();
    });

    it("bills what you're already running from the last level, and frees cash when you take a part off", () => {
      window.localStorage.setItem(KEY, JSON.stringify({ version: 2, best: { "story-1": { best: 90, stars: 3 } }, runs: [] }));
      const counts = { dns: 1, server: 1, db: 1, tls: 1, logs: 1, alerts: 1, backups: 1 };
      const rows = { dns: "edge", server: "app", db: "db", tls: "edge", logs: "ops", alerts: "ops", backups: "db" };
      window.localStorage.setItem("learned-today:canvas:story-1", JSON.stringify({ cells: {}, counts, owned: counts, links: [], rows }));
      render(<GamePlayer level={getLevel("story-2")!} />);
      expect(screen.getByTestId("cash-note").textContent).toMatch(/sales: \$730\. Running what you've built costs \$360 a month\. That leaves \$370/);
      click("Start wave 1 ▶");
      expect(screen.getByTestId("part-server")).toBeTruthy();
      expect(screen.getByTestId("coins").textContent).toBe("$370");
      tapPart("backups");
      click("Take it off (saves $30 a month)");
      expect(screen.queryByTestId("part-backups")).toBeNull();
      expect(screen.getByTestId("coins").textContent).toBe("$400");
    });

    it("fails a run with no app server, and says why", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      put("DNS", "Edge");
      click("Run wave 1 ▶");
      playOut();
      expect(screen.getAllByText(/No app server is taking requests/).length).toBeGreaterThan(0);
    });

    it("holds the first wave when you build launch day yourself", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      launchDay();
      expect(screen.queryByTestId("loose-note")).toBeNull();
      click("Run wave 1 ▶");
      playOut();
      expect(screen.getByText("✅ Wave 1 held!")).toBeTruthy();
    });

    it("opens a picker on each part of the flow: what works there first, then everything else", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      click("Add to Database");
      const dialog = screen.getByRole("dialog", { name: "Add to Database" });
      const works = within(dialog).getByText("Works in Database").parentElement!;
      expect(within(works).getByTestId("pick-db")).toBeTruthy();
      expect(within(works).queryByTestId("pick-dns")).toBeNull();
      // A database comes as SQL or NoSQL, each named.
      for (const name of ["Postgres", "MySQL", "MongoDB", "Cassandra"]) expect(within(dialog).getByRole("button", { name: `Add Database: ${name}` })).toBeTruthy();
      fireEvent.change(within(dialog).getByRole("searchbox", { name: "Search parts" }), { target: { value: "backup" } });
      expect(within(dialog).getByTestId("pick-backups")).toBeTruthy();
      expect(within(dialog).queryByTestId("pick-db")).toBeNull();
      click("Done");
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("takes a part off with one tap, and gives the cash back", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      put("App server", "Services");
      expect(screen.getByTestId("coins").textContent).toBe("$350");
      click("Take App server off");
      expect(screen.queryByTestId("part-server")).toBeNull();
      expect(screen.getByTestId("coins").textContent).toBe("$450");
      // The picker can take it off too.
      put("App server", "Services");
      click("Add to Services");
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Take App server off" }));
      click("Done");
      expect(screen.queryByTestId("part-server")).toBeNull();
    });

    it("sets HTTPS on the customer connection, not as a box in a row", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      expect(screen.getByTestId("link-customer").textContent).toMatch(/Plain HTTP/);
      click("Add to Edge");
      expect(within(screen.getByRole("dialog")).queryByTestId("pick-tls")).toBeNull();
      click("Done");
      https();
      expect(screen.getByTestId("link-customer").textContent).toMatch(/HTTPS · Let's Encrypt/);
      expect(screen.getByTestId("coins").textContent).toBe("$430");
      expect(screen.queryByTestId("part-tls")).toBeNull();
      // With nothing for customers to connect to yet, it says so on the connection.
      expect(screen.getByTestId("link-customer").parentElement!.textContent).toMatch(/needs something customers connect to/);
      click("Customer connection: HTTPS");
      click(/^🔓 Plain HTTP/);
      expect(screen.getByTestId("coins").textContent).toBe("$450");
    });

    it("shows the technology on the part, and lets you change it", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      click("Add to Database");
      click("Add Database: Cassandra");
      click("Done");
      expect(screen.getByTestId("part-db").textContent).toContain("Cassandra");
      tapPart("db");
      click("Postgres");
      expect(screen.getByTestId("part-db").textContent).toContain("Postgres");
    });

    it("pins why a run broke on the part of the flow where it broke", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      launchDay();
      tapPart("db");
      click("Cassandra");
      click("Run wave 1 ▶");
      playOut();
      expect(screen.getByTestId("broke-db").textContent).toMatch(/Cassandra has no multi-row transactions/);
      expect(screen.getByTestId("tier-db").getAttribute("data-state")).toBe("over");
    });

    it("opens every part from the first level in Senior mode", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      fireEvent.click(screen.getByRole("switch", { name: /Senior mode/ }));
      click("Start wave 1 ▶");
      click("Add to Background");
      const dialog = screen.getByRole("dialog", { name: "Add to Background" });
      for (const id of ["queue", "scheduler", "bus", "objstore"]) expect(within(dialog).getByTestId(`pick-${id}`)).toBeTruthy();
      click("Done");
      click("Add to Background");
      expect(screen.getByRole("dialog")).toBeTruthy();
    });

    it("has the reviewer fail a part that's on the board in the wrong place", () => {
      render(<GamePlayer level={getLevel("story-1")!} />);
      click("Start wave 1 ▶");
      launchDay();
      tapPart("backups");
      click("Move");
      click("Move Backups to Cache");
      click("Run wave 1 ▶");
      playOut();
      expect(screen.getAllByText(/Backups is on the board, but it does nothing in Cache/).length).toBeGreaterThan(0);
    });
  });
});
