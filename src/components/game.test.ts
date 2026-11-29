// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { cardOptions, numberOptions, type Game, type WinRule } from "../../shared/game";
import { LanguageProvider } from "../lib/language";
import { api } from "../lib/api";
import { Card, Organizer } from "./game";

vi.mock("../lib/api", () => ({
  api: {
    heartbeat: vi.fn().mockResolvedValue({ ok: true }),
    presence: vi.fn().mockResolvedValue({ cards: [1, 2] }),
    rules: vi.fn().mockImplementation(async (game: Game, _token: string, rules: WinRule[]) => ({
      ...game,
      rules,
      version: game.version + 1,
    })),
    youtubePlayer: vi.fn().mockResolvedValue({ port: 8788 }),
    draw: vi.fn().mockImplementation(async (game: Game, _token: string, option: number) => ({
      ...game,
      draws: [...game.draws, option],
      version: game.version + 1,
    })),
  },
}));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

it("isolates YouTube on a separate origin and only draws songs reported by that player", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.location.hash = "secret";
  const game: Game = {
    id: "youtube-party",
    title: "Music",
    type: "youtube",
    size: 4,
    options: numberOptions(4),
    rules: ["lines"],
    names: [],
    draws: [],
    version: 0,
    createdAt: "2026-01-01T00:00:00Z",
    playlistId: "public_playlist",
    videoIds: ["video_one", "video_two"],
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["game", game.id], game);
  client.setQueryData(["presence", game.id, "secret"], { cards: [] });
  client.setQueryData(["youtube-player-location"], "http://localhost:8788");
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
    const iframe = container.querySelector("iframe");
    if (!iframe) throw new Error("Missing YouTube player");
    const origin = new URL(iframe.src).origin;
    expect(origin).not.toBe(window.location.origin);
    const report = (source: Window | null, sender: string) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          source,
          origin: sender,
          data: { type: "youtube-playing", videoId: "video_one" },
        }),
      );
    vi.mocked(api.draw).mockClear();
    await act(async () => {
      report(iframe.contentWindow, window.location.origin);
      report(window, origin);
    });
    expect(api.draw).not.toHaveBeenCalled();
    await act(async () => report(iframe.contentWindow, origin));
    expect(api.draw).toHaveBeenCalledWith(game, "secret", 0, true);
    expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0]);
    const nextSong = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
      (button) => button.textContent?.includes("Mark next song"),
    );
    if (!nextSong) throw new Error("Missing next song button");
    await act(async () => nextSong.click());
    expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0, 1]);
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: iframe.contentWindow,
          origin,
          data: { type: "youtube-error", code: 150 },
        }),
      );
    });
    expect(container.textContent).toContain("does not allow embedding");
    expect(
      container.querySelector('a[href="https://www.youtube.com/playlist?list=public_playlist"]'),
    ).not.toBeNull();
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: iframe.contentWindow,
          origin,
          data: { type: "youtube-playing", videoId: "video_two" },
        }),
      );
    });
    expect(container.textContent).not.toContain("does not allow embedding");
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
