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
  vi.unstubAllGlobals();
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
  "draws remaining %s songs in imported order with corrections",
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
      videoIds:
        type === "youtube" ? numberOptions(4).map((number) => `video_${number}`) : undefined,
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
      vi.mocked(api.draw).mockClear();
      const nextSong = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) =>
          button.textContent?.includes(type === "youtube" ? "Play next song" : "Mark next song"),
      );
      if (!nextSong) throw new Error("Missing next song button");
      await act(async () => nextSong.click());
      const playerOrigin = "https://www.youtube-nocookie.com";
      const message = async (
        source: Window | null,
        info: number,
        origin = playerOrigin,
        time = 2,
      ) => {
        await act(async () => {
          window.dispatchEvent(
            new MessageEvent("message", {
              source,
              origin,
              data: JSON.stringify({
                event: "infoDelivery",
                info: { playerState: info, currentTime: time },
              }),
            }),
          );
        });
      };
      const firstFrame = container.querySelector("iframe");
      const firstSource = firstFrame?.contentWindow ?? null;
      if (type === "youtube") {
        expect(firstFrame?.src).toContain(`${playerOrigin}/embed/video_1?`);
        expect(firstFrame?.src).not.toContain("secret");
        expect(firstFrame?.getAttribute("referrerpolicy")).toBe("strict-origin");
        await message(firstSource, 1, window.location.origin);
        await message(window, 1);
        await message(firstSource, 3);
        await message(firstSource, 1, playerOrigin, 0.02);
        await message(firstSource, 1, playerOrigin, 0);
        expect(api.draw).not.toHaveBeenCalled();
        await message(firstSource, 1);
        await message(firstSource, 2);
        await message(firstSource, 1);
        expect(api.draw).toHaveBeenCalledTimes(1);
      } else {
        expect(firstFrame).toBeNull();
        expect(container.textContent).not.toContain("Play random song");
      }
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
      if (type === "youtube") {
        const secondFrame = container.querySelector("iframe");
        expect(secondFrame?.src).toContain("/embed/video_2?");
        await message(firstSource, 1);
        expect(client.getQueryData<Game>(["game", game.id])?.draws).toEqual([0, 2]);
        await message(secondFrame?.contentWindow ?? null, 1);
      }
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
          : "https://www.youtube.com/watch?v=video_2";
      expect(container.querySelector(`a[href="${href}"]`)).not.toBeNull();
    } finally {
      await act(async () => root.unmount());
      client.clear();
      container.remove();
      window.location.hash = "";
    }
  },
);

it("plays only undrawn YouTube entries at random and handles blocked playback and resets", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.location.hash = "secret";
  const game: Game = {
    id: "random-music",
    title: "Music",
    type: "youtube",
    size: 4,
    options: numberOptions(4).map((number) => `Song ${number}`),
    videoIds: numberOptions(4).map((number) => `video_${number}`),
    playlistId: "playlist",
    rules: ["lines"],
    names: [],
    draws: Array.from({ length: 24 }, (_, i) => i).filter((i) => i !== 6 && i !== 10),
    version: 22,
    createdAt: "2026-01-01T00:00:00Z",
  };
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const key = ["game", game.id];
  client.setQueryData(key, game);
  client.setQueryData(["presence", game.id, "secret"], { cards: [] });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  function button(text: string) {
    const match = Array.from(container.querySelectorAll("button")).find(
      (item) => item.textContent?.trim() === text,
    );
    if (!match) throw new Error(`Missing ${text}`);
    return match;
  }
  async function send(event: string, info: unknown) {
    const source = container.querySelector("iframe")?.contentWindow;
    if (!source) throw new Error("Missing YouTube frame");
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent("message", {
          source,
          origin: "https://www.youtube-nocookie.com",
          data: JSON.stringify({ event, info }),
        }),
      );
    });
  }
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
    const random = button("Play random song");
    await act(async () => button("Play next song").click());
    await send("onError", 150);
    expect(container.textContent).toContain("YouTube error 150");
    await act(async () => button("Skip to next song").click());
    expect(container.querySelector("iframe")?.src).toContain("/embed/video_11?");
    expect(client.getQueryData<Game>(key)?.draws).toEqual(game.draws);
    await act(async () => button("Stop").click());
    expect(container.querySelector("iframe")).toBeNull();
    await act(async () => random.click());
    const first = container.querySelector("iframe")?.src.includes("/video_7?") ? 6 : 10;
    const last = first === 6 ? 10 : 6;
    expect(container.querySelector("iframe")?.src).toContain(`/embed/video_${first + 1}?`);
    await send("onError", 101);
    expect(container.textContent).toContain("YouTube error 101");
    expect(client.getQueryData<Game>(key)?.draws).toEqual(game.draws);
    await act(async () => button("Mark this song").click());
    expect(client.getQueryData<Game>(key)?.draws).toEqual([...game.draws, first]);
    await act(async () => random.click());
    expect(container.querySelector("iframe")?.src).toContain(`/embed/video_${last + 1}?`);
    await send("onError", 153);
    expect(container.textContent).toContain("referrer settings");
    await act(async () => button("Retry without autoplay").click());
    const retry = container.querySelector("iframe");
    expect(retry?.src).toContain(`/embed/video_${last + 1}?`);
    expect(retry?.src).toContain("autoplay=0");
    expect(container.textContent).not.toContain("YouTube error");
    await send("infoDelivery", {
      videoData: { video_id: "unrelated" },
      playerState: 1,
      currentTime: 5,
    });
    expect(client.getQueryData<Game>(key)?.draws).toEqual([...game.draws, first]);
    await send("infoDelivery", {
      videoData: { video_id: `video_${last + 1}` },
      playerState: 1,
      currentTime: 0,
    });
    expect(client.getQueryData<Game>(key)?.draws).toEqual([...game.draws, first]);
    await send("infoDelivery", { currentTime: 1.1 });
    expect(client.getQueryData<Game>(key)?.draws).toEqual([...game.draws, first, last]);
    expect(random.disabled).toBe(true);
    expect(button("Play next song").disabled).toBe(true);
    await act(async () => button("Retry without autoplay").click());
    await send("onStateChange", 1);
    await send("infoDelivery", { currentTime: 2 });
    expect(client.getQueryData<Game>(key)?.draws).toEqual([...game.draws, first, last]);
    vi.useFakeTimers();
    await act(async () => {
      client.setQueryData(key, { ...game, round: 1, draws: [], version: 25 });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(container.querySelector("iframe")).toBeNull();
    expect(random.disabled).toBe(false);
  } finally {
    vi.useRealTimers();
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
