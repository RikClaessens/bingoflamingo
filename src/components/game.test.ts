// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { cardOptions, numberOptions, type Game, type WinRule } from "../../shared/game";
import { LanguageProvider } from "../lib/language";
import { api } from "../lib/api";
import { Card, GameLanding, Organizer, Players } from "./game";

vi.mock("../lib/api", () => ({
  api: {
    game: vi.fn(),
    heartbeat: vi.fn().mockResolvedValue({ ok: true }),
    presence: vi.fn().mockResolvedValue({ cards: [1, 2] }),
    players: vi.fn().mockImplementation(async (game: Game, _token: string, names: string[]) => ({
      ...game,
      names: names.map((name) => name.trim()),
      version: game.version + 1,
    })),
    rules: vi.fn().mockImplementation(async (game: Game, _token: string, rules: WinRule[]) => ({
      ...game,
      rules,
      version: game.version + 1,
    })),
    draw: vi
      .fn()
      .mockImplementation(async (game: Game, _token: string, option: number, drawn: boolean) => ({
        ...game,
        draws: drawn ? [...game.draws, option] : game.draws.filter((entry) => entry !== option),
        version: game.version + 1,
      })),
  },
}));

afterEach(() => {
  localStorage.clear();
  vi.mocked(api.game).mockReset();
  vi.unstubAllGlobals();
});

it("edits player slots without shifting card links and hides empty slots from players", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.location.hash = "secret";
  const game: Game = {
    id: "edit-players",
    title: "Game",
    type: "numbers",
    size: 4,
    options: numberOptions(4),
    rules: ["lines"],
    names: ["First", "Second", "Third"],
    draws: [1],
    version: 0,
    createdAt: "2026-01-01T00:00:00Z",
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  vi.mocked(api.game).mockResolvedValue(game);
  client.setQueryData(["game", game.id], game);
  client.setQueryData(["presence", game.id, "secret"], { cards: [] });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (page: React.ReactNode) =>
    root.render(
      createElement(QueryClientProvider, { client }, createElement(LanguageProvider, null, page)),
    );
  const button = (text: string) => {
    const found = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (item) => item.textContent?.trim() === text,
    );
    if (!found) throw new Error(`Missing ${text}`);
    return found;
  };
  try {
    await act(async () => render(createElement(Organizer, { id: game.id })));
    await act(async () => button("Game setup").focus());
    await act(async () => button("Edit players").click());
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!set) throw new Error("Missing input setter");
    const update = async (label: string, value: string) => {
      const field = [...container.querySelectorAll<HTMLInputElement>("input")].find((input) =>
        input.closest("label")?.textContent?.includes(label),
      );
      if (!field) throw new Error(`Missing ${label}`);
      await act(async () => {
        set.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    await update("Card 1 player", "Renamed");
    await update("Card 2 player", "");
    await act(async () => button("Add player").click());
    await update("Card 4 player", "New");
    vi.mocked(api.players).mockRejectedValueOnce(
      new Error("The game changed. Refresh and try again."),
    );
    await act(async () => button("Save players").click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "The game changed. Refresh and try again.",
    );
    expect(container.querySelector<HTMLInputElement>('input[value="New"]')?.value).toBe("New");
    await act(async () => button("Save players").click());
    expect(api.players).toHaveBeenLastCalledWith(game, "secret", ["Renamed", "", "Third", "New"]);
    await vi.waitFor(() =>
      expect(client.getQueryData<Game>(["game", game.id])?.names).toEqual([
        "Renamed",
        "",
        "Third",
        "New",
      ]),
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(container.querySelector('a[href="/edit-players/cards/3"]')?.textContent).toContain(
      "Third",
    );
    expect(container.querySelector('a[href="/edit-players/cards/2"]')).toBeNull();
    await act(async () => render(createElement(Players, { id: game.id })));
    expect(container.querySelector('a[href="/edit-players/cards/2"]')).toBeNull();
    expect(container.querySelector('a[href="/edit-players/cards/3"]')?.textContent).toContain(
      "Third",
    );
  } finally {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    window.location.hash = "";
  }
});

it.each(["copied", "blocked", "denied"] as const)(
  "copies the actual sharing URL or exposes it for manual copying (%s)",
  async (mode) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    window.location.hash = "secret";
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const command = Object.getOwnPropertyDescriptor(document, "execCommand");
    let copied = "";
    const legacyCopy = vi.fn(() => {
      const field = document.activeElement;
      if (!(field instanceof HTMLTextAreaElement)) throw new Error("Missing selected copy field");
      copied = field.value;
      return mode === "copied";
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value:
        mode === "denied"
          ? { writeText: vi.fn().mockRejectedValue(new Error("Not allowed")) }
          : undefined,
    });
    Object.defineProperty(document, "execCommand", { configurable: true, value: legacyCopy });
    const game: Game = {
      id: "copy-party",
      title: "Copy",
      type: "numbers",
      size: 4,
      options: numberOptions(4),
      rules: ["lines"],
      names: [],
      draws: [],
      version: 0,
      createdAt: "2026-01-01T00:00:00Z",
    };
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["game", game.id], game);
    client.setQueryData(["presence", game.id, "secret"], { cards: [] });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          createElement(
            QueryClientProvider,
            { client },
            createElement(LanguageProvider, null, createElement(Organizer, { id: game.id })),
          ),
        ),
      );
      const setup = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(
        (button) => button.textContent === "Game setup",
      );
      if (!setup) throw new Error("Missing setup tab");
      await act(async () => setup.focus());
      const share = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) => button.textContent?.includes("Share player page"),
      );
      if (!share) throw new Error("Missing sharing button");
      await act(async () => share.focus());
      await act(async () => share.click());
      const expected = `${window.location.origin}/copy-party/players`;
      if (mode === "copied") {
        expect(copied).toBe(expected);
        expect(container.textContent).toContain("Copied!");
        expect(document.activeElement).toBe(share);
        expect(container.querySelector("textarea")).toBeNull();
      } else {
        expect(
          container.querySelector<HTMLInputElement>('input[aria-label="Link to copy"]')?.value,
        ).toBe(expected);
        expect(container.textContent).toContain("Select the link below");
      }
      if (mode === "denied") expect(legacyCopy).not.toHaveBeenCalled();
    } finally {
      await act(async () => root.unmount());
      client.clear();
      container.remove();
      window.location.hash = "";
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
      if (command) Object.defineProperty(document, "execCommand", command);
      else Reflect.deleteProperty(document, "execCommand");
    }
  },
);

it.each(["youtube", "spotify"] as const)(
  "hides %s playlist links on the game, player picker, and card pages",
  async (type) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const game: Game = {
      id: "music-party",
      title: "Music",
      type,
      size: 4,
      options: numberOptions(4).map((number) => `Song ${number}`),
      rules: ["lines"],
      names: ["Player"],
      draws: [],
      version: 0,
      createdAt: "2026-01-01T00:00:00Z",
      playlistId: "3cEYpjA9oz9GiPac4AsH4n",
    };
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["game", game.id], game);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const page of [
        createElement(GameLanding, { id: game.id }),
        createElement(Players, { id: game.id }),
        createElement(Card, { id: game.id, number: "1" }),
      ]) {
        await act(async () =>
          root.render(
            createElement(
              QueryClientProvider,
              { client },
              createElement(LanguageProvider, null, page),
            ),
          ),
        );
        expect(container.querySelector('a[href*="spotify.com"]')).toBeNull();
        expect(container.querySelector('a[href*="youtube.com"]')).toBeNull();
      }
    } finally {
      await act(async () => root.unmount());
      client.clear();
      container.remove();
    }
  },
);

it.each(["youtube", "spotify"] as const)(
  "runs %s externally and marks remaining songs in imported order",
  async (type) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    window.location.hash = "secret";
    const game: Game = {
      id: "youtube-party",
      title: "Music",
      type,
      size: 4,
      options: numberOptions(4).map((number) => `Song ${number} - Artist`),
      rules: ["lines"],
      names: [],
      draws: [],
      version: 0,
      createdAt: "2026-01-01T00:00:00Z",
      playlistId: "3cEYpjA9oz9GiPac4AsH4n",
      videoIds: ["video_one", "video_two"],
    };
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["game", game.id], game);
    client.setQueryData(["presence", game.id, "secret"], { cards: [] });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(
          createElement(
            QueryClientProvider,
            { client },
            createElement(LanguageProvider, null, createElement(Organizer, { id: game.id })),
          ),
        ),
      );
      expect(container.querySelector("iframe")).toBeNull();
      vi.mocked(api.draw).mockClear();
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            origin: window.location.origin,
            data: { type: "youtube-playing", videoId: "video_one" },
          }),
        );
      });
      expect(api.draw).not.toHaveBeenCalled();
      const nextSong = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) => button.textContent?.includes("Mark next song"),
      );
      if (!nextSong) throw new Error("Missing next song button");
      expect(nextSong.classList.contains("primary")).toBe(true);
      await act(async () => nextSong.click());
      expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0]);
      const input = container.querySelector<HTMLInputElement>('input[type="search"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (!input || !setter) throw new Error("Missing search input");
      await act(async () => {
        setter.call(input, "Song 3 - Artist");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(container.querySelectorAll(".draw-option")).toHaveLength(1);
      await act(async () => container.querySelector<HTMLButtonElement>(".draw-option")?.click());
      expect(input.value).toBe("");
      await act(async () => nextSong.click());
      expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0, 2, 1]);
      expect(
        Array.from(
          container.querySelectorAll(".music-draw-history li"),
          (item) => item.textContent,
        ),
      ).toEqual(["Song 2 - Artist", "Song 3 - Artist", "Song 1 - Artist"]);
      expect(container.textContent).toContain("Next song: Song 4 - Artist");
      const href =
        type === "spotify"
          ? "https://open.spotify.com/playlist/3cEYpjA9oz9GiPac4AsH4n"
          : "https://www.youtube.com/playlist?list=3cEYpjA9oz9GiPac4AsH4n";
      expect(container.querySelector(`a[href="${href}"]`)?.classList.contains("secondary")).toBe(
        true,
      );
    } finally {
      await act(async () => root.unmount());
      client.clear();
      container.remove();
      window.location.hash = "";
    }
  },
);

it.each(["youtube", "spotify"] as const)(
  "marks the next %s song with the shortcut only when the live action is available",
  async (type) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    window.location.hash = "secret";
    const game: Game = {
      id: "hotkey-party",
      title: "Music",
      type,
      size: 4,
      options: ["First", "Second"],
      rules: ["lines"],
      names: [],
      draws: [],
      version: 0,
      createdAt: "2026-01-01T00:00:00Z",
      playlistId: "3cEYpjA9oz9GiPac4AsH4n",
    };
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["game", game.id], game);
    client.setQueryData(["presence", game.id, "secret"], { cards: [] });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const keyboard = (target: EventTarget = document, repeat = false) => {
      target.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          code: "ArrowRight",
          repeat,
          bubbles: true,
        }),
      );
    };
    const release = () =>
      document.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: "ArrowRight",
          code: "ArrowRight",
          bubbles: true,
        }),
      );
    try {
      await act(async () =>
        root.render(
          createElement(
            QueryClientProvider,
            { client },
            createElement(LanguageProvider, null, createElement(Organizer, { id: game.id })),
          ),
        ),
      );
      vi.mocked(api.draw).mockClear();
      const markButton = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) => button.textContent?.includes("Mark next song"),
      );
      expect(markButton?.getAttribute("aria-keyshortcuts")).toBe("ArrowRight");
      const input = container.querySelector<HTMLInputElement>('input[type="search"]');
      if (!input) throw new Error("Missing search field");
      await act(async () => {
        input.focus();
        keyboard(input);
        release();
      });
      expect(api.draw).not.toHaveBeenCalled();
      input.blur();
      const liveTab = Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
      ).find((button) => button.textContent === "Live game");
      if (!liveTab) throw new Error("Missing live tab");
      await act(async () => {
        liveTab.focus();
        keyboard(liveTab);
        release();
      });
      expect(api.draw).not.toHaveBeenCalled();
      const setupTab = Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
      ).find((button) => button.textContent === "Game setup");
      if (!setupTab) throw new Error("Missing setup tab");
      await vi.waitFor(() => expect(document.activeElement).toBe(setupTab));
      await act(async () => {
        liveTab.focus();
        liveTab.blur();
      });
      await act(async () => {
        keyboard();
        keyboard(document, true);
        release();
      });
      expect(api.draw).toHaveBeenCalledTimes(1);
      expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0]);

      const setup = container.querySelector<HTMLButtonElement>(
        '[role="tab"][data-state="inactive"]',
      );
      if (!setup) throw new Error("Missing setup tab");
      await act(async () => setup.focus());
      await act(async () => {
        keyboard();
        release();
      });
      expect(api.draw).toHaveBeenCalledTimes(1);
      const live = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(
        (button) => button.textContent === "Live game",
      );
      if (!live) throw new Error("Missing live tab");
      await act(async () => live.focus());
      const reset = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) => button.textContent?.includes("Reset game"),
      );
      if (!reset) throw new Error("Missing reset button");
      await act(async () => reset.click());
      await act(async () => {
        keyboard();
        release();
      });
      expect(api.draw).toHaveBeenCalledTimes(1);
      const cancel = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) => button.textContent === "Cancel",
      );
      if (!cancel) throw new Error("Missing cancel button");
      await act(async () => cancel.click());
      await act(async () => {
        keyboard();
        release();
      });
      expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0, 1]);
      await act(async () => {
        keyboard();
        release();
      });
      expect(api.draw).toHaveBeenCalledTimes(2);
    } finally {
      await act(async () => root.unmount());
      client.clear();
      container.remove();
      window.location.hash = "";
    }
  },
);

it("does not start another shortcut draw while a previous draw is pending", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.location.hash = "secret";
  const game: Game = {
    id: "busy-party",
    title: "Music",
    type: "spotify",
    size: 4,
    options: ["First", "Second"],
    rules: ["lines"],
    names: [],
    draws: [],
    version: 0,
    createdAt: "2026-01-01T00:00:00Z",
    playlistId: "3cEYpjA9oz9GiPac4AsH4n",
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["game", game.id], game);
  client.setQueryData(["presence", game.id, "secret"], { cards: [] });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let finish: ((game: Game) => void) | undefined;
  vi.mocked(api.draw)
    .mockClear()
    .mockImplementationOnce(() => new Promise<Game>((resolve) => (finish = resolve)));
  const press = () => {
    for (const type of ["keydown", "keyup"]) {
      document.dispatchEvent(
        new KeyboardEvent(type, {
          key: "ArrowRight",
          code: "ArrowRight",
          bubbles: true,
        }),
      );
    }
  };
  try {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(LanguageProvider, null, createElement(Organizer, { id: game.id })),
        ),
      ),
    );
    await act(async () => {
      press();
      press();
    });
    expect(api.draw).toHaveBeenCalledTimes(1);
    await act(async () => {
      press();
    });
    expect(api.draw).toHaveBeenCalledTimes(1);
    if (!finish) throw new Error("Missing pending draw");
    const finishDraw = finish;
    await act(async () => finishDraw({ ...game, draws: [0], version: 1 }));
    await act(async () => press());
    expect(api.draw).toHaveBeenCalledTimes(2);
    expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0, 1]);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    window.location.hash = "";
  }
});

it.each(["numbers", "free"] as const)(
  "keeps one %s label through marking, unmarking, and a completed row",
  async (type) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const game: Game = {
      id: "party",
      title: "Party",
      type,
      size: 5,
      options: numberOptions(5).map((option) => (type === "numbers" ? option : `Option ${option}`)),
      rules: ["row"],
      names: [],
      draws: [],
      version: 0,
      createdAt: "2026-01-01T00:00:00Z",
    };
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["game", game.id], game);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(
          createElement(
            QueryClientProvider,
            { client },
            createElement(
              LanguageProvider,
              null,
              createElement(Card, { id: game.id, number: "1" }),
            ),
          ),
        );
      });
      const square = container.querySelector<HTMLButtonElement>(".square");
      expect(square).not.toBeNull();
      if (!square) throw new Error("Missing card square");
      const label = square.textContent;
      for (let attempt = 0; attempt < 2; attempt++) {
        await act(async () => square.click());
        const effect = square.querySelector(".square-mark-effect");
        expect(effect).not.toBeNull();
        await act(async () => effect?.dispatchEvent(new Event("animationend", { bubbles: true })));
        expect(square.textContent).toBe(label);
        expect(square.querySelectorAll("span:not([aria-hidden])")).toHaveLength(1);
        await act(async () => square.click());
        expect(square.textContent).toBe(label);
      }
      const row = Array.from(container.querySelectorAll<HTMLButtonElement>(".square")).slice(0, 5);
      const labels = row.map((item) => item.textContent);
      for (const item of row) {
        await act(async () => item.click());
        const effect = item.querySelector(".square-mark-effect");
        await act(async () => effect?.dispatchEvent(new Event("animationend", { bubbles: true })));
      }
      expect(container.querySelectorAll(".square-celebration")).toHaveLength(5);
      expect(row.map((item) => item.textContent)).toEqual(labels);
    } finally {
      await act(async () => root.unmount());
      client.clear();
      container.remove();
    }
  },
);

it("shows a potential bingo for a completed row and column at the two-line threshold", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.location.hash = "secret";
  const game: Game = {
    id: "mixed-lines",
    title: "Mixed lines",
    type: "numbers",
    size: 4,
    options: numberOptions(4),
    rules: ["lines-2"],
    names: ["Player"],
    draws: [],
    version: 0,
    createdAt: "2026-01-01T00:00:00Z",
  };
  const card = cardOptions(game, 1);
  game.draws = [...new Set([...card.slice(0, 4), card[4], card[8], card[12]])];
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["game", game.id], game);
  client.setQueryData(["presence", game.id, "secret"], { cards: [1] });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(LanguageProvider, null, createElement(Organizer, { id: game.id })),
        ),
      ),
    );
    expect(container.querySelector(".bingo-status")?.textContent).toBe("Potential bingo!");
    expect(container.querySelectorAll(".mini-card .drawn")).toHaveLength(7);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    window.location.hash = "";
  }
});

it("updates potential wins when the organizer selects a higher row threshold", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.location.hash = "secret";
  const game: Game = {
    id: "party",
    title: "Party",
    type: "numbers",
    size: 4,
    options: numberOptions(4),
    rules: ["row"],
    names: ["First", "Second"],
    draws: [],
    version: 0,
    createdAt: "2026-01-01T00:00:00Z",
  };
  game.draws = cardOptions(game, 1).slice(0, 4);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["game", game.id], game);
  client.setQueryData(["presence", game.id, "secret"], { cards: [1, 2] });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(LanguageProvider, null, createElement(Organizer, { id: game.id })),
        ),
      ),
    );
    expect(container.querySelector('.organizer-tab[data-state="active"]')?.textContent).toBe(
      "Live game",
    );
    const first = container.querySelector(".compact-online-list li");
    expect(first?.querySelector(".online-name")?.textContent).toBe("First");
    expect(first?.querySelector(".bingo-status")).not.toBeNull();
    expect(first?.querySelectorAll(".mini-card .drawn")).toHaveLength(4);
    function toggle(label: string) {
      const button = Array.from(
        container.querySelectorAll<HTMLButtonElement>(".win-toggles button"),
      ).find((item) => item.textContent === label);
      if (!button) throw new Error(`Missing ${label}`);
      return button;
    }
    expect(container.querySelectorAll(".win-toggles button")).toHaveLength(4);
    await act(async () => toggle("2 rows or columns").click());
    expect(client.getQueryData<Game>(["game", game.id])?.rules).toEqual(["lines-2"]);
    expect(container.querySelector(".bingo-status")).toBeNull();
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!input || !setter) throw new Error("Missing search input");
    await act(async () => {
      setter.call(input, "24");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
      Array.from(container.querySelectorAll(".draw-option"), (button) => button.textContent),
    ).toEqual(["24"]);
    await act(async () => container.querySelector<HTMLButtonElement>(".draw-option")?.click());
    expect(client.getQueryData<Game>(["game", game.id])?.draws).toContain(23);
    expect(input.value).toBe("");
    expect(container.querySelectorAll(".draw-option")).toHaveLength(game.options.length);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    window.location.hash = "";
  }
});
