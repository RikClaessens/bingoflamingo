// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "../lib/language";
import { Home } from "./home";
import { api } from "../lib/api";

const imported = vi.hoisted(() => ({
  spotify: Array.from({ length: 24 }, (_, index) => ({
    id: String(index).padStart(22, "0"),
    title: `Song ${index + 1}`,
    artists: ["Artist"],
  })),
  youtube: Array.from({ length: 24 }, (_, index) => ({
    title: `Video ${index + 1}`,
    videoId: `video_${index}`,
  })),
}));
vi.mock("../lib/api", () => ({
  api: {
    spotify: vi.fn().mockResolvedValue({ entries: imported.spotify }),
    youtube: vi.fn().mockResolvedValue({ entries: imported.youtube }),
  },
}));

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(["spotify", "youtube"] as const)(
  "detects %s from the pasted URL and offers a collapsed ordered preview",
  async (source) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.mocked(api.spotify).mockClear();
    vi.mocked(api.youtube).mockClear();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(createElement(LanguageProvider, null, createElement(Home))),
      );
      const music = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) => button.textContent === "Music bingo",
      );
      if (!music) throw new Error("Missing music choice");
      await act(async () => music.click());
      const input = container.querySelector<HTMLInputElement>('input[type="url"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (!input || !setter) throw new Error("Missing playlist input");
      const id = "3cEYpjA9oz9GiPac4AsH4n";
      await act(async () => {
        setter.call(
          input,
          source === "spotify"
            ? `https://open.spotify.com/playlist/${id}?si=share`
            : `https://www.youtube.com/playlist?list=${id}`,
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const button = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (item) => item.textContent === "Import playlist",
      );
      if (!button) throw new Error("Missing import button");
      await act(async () => button.click());
      expect(source === "spotify" ? api.spotify : api.youtube).toHaveBeenCalledWith(id);
      expect(source === "spotify" ? api.youtube : api.spotify).not.toHaveBeenCalled();
      const preview = container.querySelector("details");
      expect(preview?.open).toBe(false);
      expect(
        Array.from(container.querySelectorAll(".playlist-preview li"), (item) => item.textContent),
      ).toEqual(
        source === "spotify"
          ? imported.spotify.map((track) => `${track.title} - Artist`)
          : imported.youtube.map((entry) => entry.title),
      );
      expect(
        Array.from(container.querySelectorAll("button"), (item) => item.textContent),
      ).not.toContain("Spotify");
      await act(async () => {
        setter.call(input, "");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(container.querySelector(".playlist-preview")).toBeNull();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

it.each([false, true])(
  "confirms recent-game removal and handles storage failure (%s)",
  async (fails) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const games = [
      { id: "first", title: "First", token: "one" },
      { id: "second", title: "Second", token: "two" },
    ];
    localStorage.setItem("bingoflamingo.games", JSON.stringify(games));
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    function button(label: string): HTMLButtonElement {
      const result = Array.from(document.querySelectorAll("button")).find(
        (item) => item.textContent === label || item.getAttribute("aria-label") === label,
      );
      if (!result) throw new Error(`Missing button: ${label}`);
      return result;
    }
    try {
      await act(async () =>
        root.render(createElement(LanguageProvider, null, createElement(Home))),
      );
      await act(async () => button("Remove First from recent games").click());
      expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
      await act(async () => button("Cancel").click());
      expect(JSON.parse(localStorage.getItem("bingoflamingo.games") ?? "[]")).toEqual(games);
      await act(async () => button("Remove First from recent games").click());
      const diskGames = [...games, { id: "third", title: "Third", token: "three" }];
      localStorage.setItem("bingoflamingo.games", JSON.stringify(diskGames));
      if (fails)
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
          throw new Error("Storage unavailable");
        });
      await act(async () => button("Remove from recent games").click());
      if (fails) {
        expect(document.querySelector('[role="alert"]')?.textContent).toContain("could not remove");
        expect(container.querySelectorAll(".saved-game")).toHaveLength(2);
        expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
      } else {
        expect(JSON.parse(localStorage.getItem("bingoflamingo.games") ?? "[]")).toEqual(
          diskGames.slice(1),
        );
        expect(container.querySelector('a[href="/first/organize#one"]')).toBeNull();
        expect(container.querySelector('a[href="/second/organize#two"]')).not.toBeNull();
        expect(document.querySelector('[role="alertdialog"]')).toBeNull();
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
