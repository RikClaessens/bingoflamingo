// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { numberOptions, type Game } from "../../shared/game";
import { LanguageProvider } from "../lib/language";
import { Card } from "./game";

vi.mock("../lib/api", () => ({
  api: {
    heartbeat: vi.fn().mockResolvedValue({ ok: true }),
  },
}));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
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
