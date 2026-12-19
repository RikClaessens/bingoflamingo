// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "../lib/language";
import { BingoCreate, Home } from "./home";
import { api } from "../lib/api";
import { createGameSchema } from "../../shared/game";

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
    create: vi.fn().mockRejectedValue(new Error("Creation stopped")),
  },
}));

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("offers quiz creation and restores saved quizmaster links", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.setItem(
    "bingoflamingo.quizzes",
    JSON.stringify([{ id: "abcdefgh", title: "Trivia", token: "secret" }]),
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(LanguageProvider, null, createElement(Home))));
    expect(container.querySelector('a[href="/quiz/create"]')?.textContent).toContain("Quiz");
    expect(container.querySelector('a[href="/q/abcdefgh/host#secret"]')?.textContent).toContain(
      "Trivia",
    );
    expect(container.querySelector('a[href="/bingo/create"]')?.textContent).toContain("Bingo");
    expect(container.querySelector("form")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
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
        root.render(createElement(LanguageProvider, null, createElement(BingoCreate))),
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
      expect(container.querySelector(".import-success [aria-hidden=true] svg")).not.toBeNull();
      const spotifyLink = container.querySelector<HTMLAnchorElement>(".spotify-link");
      if (source === "spotify") {
        expect(spotifyLink?.href).toBe(`https://open.spotify.com/playlist/${id}`);
        expect(spotifyLink?.querySelector("svg path")).not.toBeNull();
      } else {
        expect(spotifyLink).toBeNull();
      }
      const summary = preview?.querySelector("summary");
      if (!summary) throw new Error("Missing imported songs toggle");
      await act(async () => summary.click());
      expect(preview?.open).toBe(true);
      expect(
        Array.from(
          container.querySelectorAll<HTMLInputElement>(".playlist-preview input"),
          (item) => item.value,
        ),
      ).toEqual(
        source === "spotify"
          ? imported.spotify.map((track) => `${track.title} - Artist`)
          : imported.youtube.map((entry) => entry.title),
      );
      await act(async () => summary.click());
      expect(preview?.open).toBe(false);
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

it.each(["spotify", "youtube"] as const)(
  "edits and removes %s songs without misaligning metadata",
  async (source) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.mocked(api.create).mockClear();
    const spotify = [
      ...imported.spotify,
      { id: "0000000000000000000024", title: "Song 25", artists: ["Artist"] },
    ];
    const youtube = [
      ...imported.youtube.slice(0, 22),
      { title: "  VIDEO 3 ", videoId: "video_22" },
      { title: "Video 3 (2)", videoId: "video_23" },
      imported.youtube[2],
    ];
    if (source === "spotify") {
      vi.mocked(api.spotify)
        .mockResolvedValueOnce({ entries: [...spotify, spotify[0], spotify[1]] })
        .mockResolvedValueOnce({ entries: spotify });
    } else vi.mocked(api.youtube).mockResolvedValueOnce({ entries: youtube });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(createElement(LanguageProvider, null, createElement(BingoCreate))),
      );
      const buttons = () => Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
      const music = buttons().find((button) => button.textContent === "Music bingo");
      if (!music) throw new Error("Missing music choice");
      await act(async () => music.click());
      const url = container.querySelector<HTMLInputElement>('input[type="url"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (!url || !setter) throw new Error("Missing playlist URL");
      const setValue = async (input: HTMLInputElement, value: string) =>
        act(async () => {
          setter.call(input, value);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        });
      await setValue(
        url,
        source === "spotify"
          ? "https://open.spotify.com/playlist/3cEYpjA9oz9GiPac4AsH4n"
          : "https://music.youtube.com/playlist?list=PLSyu3UMfQcXQ&si=share&drli=1",
      );
      const importButton = buttons().find((button) => button.textContent === "Import playlist");
      if (!importButton) throw new Error("Missing import button");
      await act(async () => importButton.click());
      if (source === "spotify") {
        const groups = container.querySelectorAll('[role="alert"] li');
        expect(Array.from(groups, (group) => group.querySelector("strong")?.textContent)).toEqual([
          "Song 1 - Artist",
          "Song 2 - Artist",
        ]);
        expect(groups[0].textContent).toContain("#26");
        expect(groups[1].textContent).toContain("#27");
        await act(async () => importButton.click());
        expect(container.querySelector('[role="alert"]')).toBeNull();
        expect(container.textContent).toContain("25 songs ready");
      }
      const first = container.querySelector<HTMLInputElement>('input[aria-label="Song 1 label"]');
      const second = container.querySelector<HTMLInputElement>('input[aria-label="Song 2 label"]');
      const createButton = buttons().find((button) =>
        button.textContent?.includes("Create my bingo"),
      );
      if (!first || !second || !createButton) throw new Error("Missing song controls");
      if (source === "youtube") {
        expect(api.youtube).toHaveBeenLastCalledWith("PLSyu3UMfQcXQ");
        expect(createButton.disabled).toBe(true);
        expect(container.querySelector(".import-success")).toBeNull();
        const warning = container.querySelector('[role="alert"]');
        if (!warning) throw new Error("Missing duplicate warning");
        expect(warning.textContent).toContain("Video 3");
        expect(Array.from(warning.querySelectorAll("button"), (item) => item.textContent)).toEqual([
          "#3",
          "#23",
          "#25",
        ]);
        expect(container.querySelector<HTMLAnchorElement>(".duplicate-songs a")?.href).toBe(
          "https://music.youtube.com/playlist?list=PLSyu3UMfQcXQ",
        );
        const edit = container.querySelector<HTMLButtonElement>('[aria-label="Edit song 23"]');
        if (!edit) throw new Error("Missing duplicate position");
        await act(async () => edit.click());
        expect(container.querySelector("details")?.open).toBe(true);
        expect(document.activeElement?.getAttribute("aria-label")).toBe("Song 23 label");
        expect((document.activeElement as HTMLInputElement).value).toBe("  VIDEO 3 ");
        const fix = buttons().find((button) => button.textContent === "Auto-fix labels");
        if (!fix) throw new Error("Missing auto-fix");
        await act(async () => fix.click());
        expect(container.querySelector('[role="alert"]')).toBeNull();
        expect(container.textContent).toContain("25 songs ready");
      }
      expect(createButton.disabled).toBe(false);
      await setValue(first, "");
      expect(container.textContent).toContain("Song labels cannot be empty.");
      expect(createButton.disabled).toBe(true);
      await setValue(first, second.value.toUpperCase());
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(first.value);
      expect(first.getAttribute("aria-invalid")).toBe("true");
      expect(second.getAttribute("aria-invalid")).toBe("true");
      expect(createButton.disabled).toBe(true);
      await setValue(first, "My custom bingo song");
      expect(container.querySelector('[role="alert"]')).toBeNull();
      expect(createButton.disabled).toBe(false);
      const enter = new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      });
      await act(async () => first.dispatchEvent(enter));
      expect(enter.defaultPrevented).toBe(true);
      expect(api.create).not.toHaveBeenCalled();
      const remove = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Remove song 2"]',
      );
      if (!remove) throw new Error("Missing remove button");
      await act(async () => remove.click());
      expect(container.querySelectorAll(".playlist-preview input")).toHaveLength(24);
      expect(createButton.disabled).toBe(false);
      expect(container.textContent).toContain("24 songs ready");
      const name = container.querySelector<HTMLInputElement>("input:not([type])");
      if (!name) throw new Error("Missing game name");
      await setValue(name, "Music party");
      const form = container.querySelector("form");
      if (!form) throw new Error("Missing game form");
      await act(async () =>
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
      );
      const input = vi.mocked(api.create).mock.calls[0]?.[0];
      expect(createGameSchema.safeParse(input).success).toBe(true);
      expect(input?.options.slice(0, 2)).toEqual([
        "My custom bingo song",
        source === "spotify" ? "Song 3 - Artist" : "Video 3",
      ]);
      if (source === "spotify") {
        expect(input?.spotifyTracks?.slice(0, 2)).toEqual([spotify[0], spotify[2]]);
      } else {
        expect(input?.playlistId).toBe("PLSyu3UMfQcXQ");
        expect(input?.videoIds).toEqual(
          youtube.filter((_, i) => i !== 1).map((song) => song.videoId),
        );
        expect(input?.options.slice(-3)).toEqual(["VIDEO 3 (3)", "Video 3 (2)", "Video 3 (4)"]);
      }
      const nextRemove = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Remove song 2"]',
      );
      if (!nextRemove) throw new Error("Missing next remove button");
      await act(async () => nextRemove.click());
      expect(container.textContent).toContain("At least 24 unique options");
      expect(createButton.disabled).toBe(true);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

it.each(["success", "failure"] as const)(
  "shows the flamingo only while a playlist import is pending (%s)",
  async (outcome) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    let resolveImport!: (value: { entries: typeof imported.spotify }) => void;
    let rejectImport!: (reason: Error) => void;
    vi.mocked(api.spotify).mockReturnValueOnce(
      new Promise((resolve, reject) => {
        resolveImport = resolve;
        rejectImport = reject;
      }),
    );
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () =>
        root.render(createElement(LanguageProvider, null, createElement(BingoCreate))),
      );
      const buttons = () => Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
      const music = buttons().find((button) => button.textContent === "Music bingo");
      if (!music) throw new Error("Missing music choice");
      await act(async () => music.click());
      const input = container.querySelector<HTMLInputElement>('input[type="url"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (!input || !setter) throw new Error("Missing playlist input");
      await act(async () => {
        setter.call(input, "https://open.spotify.com/playlist/3cEYpjA9oz9GiPac4AsH4n");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const button = buttons().find((item) => item.textContent === "Import playlist");
      if (!button) throw new Error("Missing import button");
      await act(async () => button.click());
      expect(button.disabled).toBe(true);
      expect(button.textContent).toBe("Importing…");
      expect(container.querySelector('[role="status"]')?.textContent).toContain(
        "Flamingo is gathering your songs!",
      );
      expect(container.querySelector(".playlist-importing img")?.getAttribute("src")).toBe(
        "/flamingo.png",
      );
      expect(
        buttons().find((item) => item.textContent?.includes("Create my bingo"))?.disabled,
      ).toBe(true);
      expect(container.textContent).not.toContain("Creating…");
      await act(async () => {
        if (outcome === "success") resolveImport({ entries: imported.spotify });
        else rejectImport(new Error("Import failed"));
      });
      expect(container.querySelector(".playlist-importing")).toBeNull();
      expect(button.disabled).toBe(false);
      if (outcome === "success") {
        expect(container.textContent).toContain("24 songs ready");
      } else {
        expect(container.querySelector('[role="alert"]')?.textContent).toBe("Import failed");
      }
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
