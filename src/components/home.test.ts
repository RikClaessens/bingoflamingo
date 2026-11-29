// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "../lib/language";
import { Home } from "./home";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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
