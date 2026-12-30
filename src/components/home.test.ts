// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "../lib/language";
import { BingoCreate, Home } from "./home";
import { api } from "../lib/api";
import { createGameSchema } from "../../shared/game";
import { validateBingoSearch } from "../routes/bingo.create";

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

it("offers three bingo choices and restores saved games", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.setItem(
    "bingoflamingo.games",
    JSON.stringify([{ id: "abcdefgh", title: "Party", token: "secret" }]),
  );
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(LanguageProvider, null, createElement(Home))));
    for (const [type, title] of [
      ["numbers", "Numbers bingo"],
      ["music", "Music bingo"],
      ["custom", "Custom bingo"],
    ]) {
      expect(
        container.querySelector(`a[href="/bingo/create?type=${type}"]`)?.textContent,
      ).toContain(title);
    }
    expect(container.querySelector('a[href="/abcdefgh/organize#secret"]')?.textContent).toContain(
      "Party",
    );
    expect(container.querySelector("form")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("selects the number range, defaults to 75, and prevents 50 on 6×6 cards", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(api.create).mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(BingoCreate))),
    );
    const button = (label: string) => {
      const element = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(
        (item) => item.textContent === label,
      );
      if (!element) throw new Error(`Missing ${label}`);
      return element;
    };
    expect(button("1 to 75").getAttribute("aria-pressed")).toBe("true");
    await act(async () => button("5 × 5").click());
    expect(button("1 to 75").getAttribute("aria-pressed")).toBe("true");
    await act(async () => button("1 to 50").click());
    expect(button("1 to 50").getAttribute("aria-pressed")).toBe("true");
    await act(async () => button("6 × 6").click());
    expect(button("1 to 50").disabled).toBe(true);
    expect(button("1 to 75").getAttribute("aria-pressed")).toBe("true");
    await act(async () => button("1 to 100").click());
    const title = container.querySelector<HTMLInputElement>("input[maxlength='80']");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!title || !setter) throw new Error("Missing game name");
    await act(async () => {
      setter.call(title, "Numbers");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing form");
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(api.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: "numbers", size: 6, numberCount: 100 }),
    );
    await act(async () => button("Your own words").click());
    expect(container.textContent).not.toContain("Number range");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it.each([
  [undefined, "numbers", "Numbers"],
  ["invalid", "numbers", "Numbers"],
  ["numbers", "numbers", "Numbers"],
  ["music", "music", "Music bingo"],
  ["custom", "custom", "Your own words"],
] as const)("prefills %s as %s and allows changing it", async (input, choice, label) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { type } = validateBingoSearch({ type: input });
  expect(type).toBe(choice);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(LanguageProvider, null, createElement(BingoCreate, { initialType: type })),
      ),
    );
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>(".choice"));
    const selected = buttons.find((button) => button.textContent === label);
    expect(selected?.getAttribute("aria-pressed")).toBe("true");
    const other = buttons.find(
      (button) => button.textContent === (choice === "music" ? "Numbers" : "Music bingo"),
    );
    if (!other) throw new Error("Missing alternative choice");
    await act(async () => other.click());
    expect(other.getAttribute("aria-pressed")).toBe("true");
    expect(selected?.getAttribute("aria-pressed")).toBe("false");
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
    const youtube = [...imported.youtube, { title: "Video 25", videoId: "video_24" }];
    if (source === "spotify") vi.mocked(api.spotify).mockResolvedValueOnce({ entries: spotify });
    else vi.mocked(api.youtube).mockResolvedValueOnce({ entries: youtube });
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
          : "https://www.youtube.com/playlist?list=3cEYpjA9oz9GiPac4AsH4n",
      );
      const importButton = buttons().find((button) => button.textContent === "Import playlist");
      if (!importButton) throw new Error("Missing import button");
      await act(async () => importButton.click());
      const first = container.querySelector<HTMLInputElement>('input[aria-label="Song 1 label"]');
      const second = container.querySelector<HTMLInputElement>('input[aria-label="Song 2 label"]');
      const createButton = buttons().find((button) =>
        button.textContent?.includes("Create my bingo"),
      );
      if (!first || !second || !createButton) throw new Error("Missing song controls");
      await setValue(first, "");
      expect(container.textContent).toContain("Song labels cannot be empty.");
      expect(createButton.disabled).toBe(true);
      await setValue(first, second.value.toUpperCase());
      expect(container.textContent).toContain("Song labels must be unique.");
      expect(createButton.disabled).toBe(true);
      await setValue(first, "My custom bingo song");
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
        expect(input?.videoIds?.slice(0, 2)).toEqual(["video_0", "video_2"]);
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
