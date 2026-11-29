import { describe, expect, it } from "vitest";
import { cardOptions, createGameSchema, minimumOptions, numberOptions, winningRules } from "./game";

describe("bingo cards", () => {
  const game = { id: "party", size: 4 as const, options: numberOptions(4) };

  it("generates stable, distinct cards with no repeated option", () => {
    const card = cardOptions(game, 1);
    expect(card).toEqual(cardOptions(game, 1));
    expect(card).not.toEqual(cardOptions(game, 2));
    expect(new Set(card).size).toBe(16);
    expect(() => cardOptions(game, 0)).toThrow();
  });

  it("requires a 50% option margin for custom games", () => {
    const input = { title: "Fun", type: "free", size: 4, rules: ["row"], names: [] };
    expect(minimumOptions(4)).toBe(24);
    expect(
      createGameSchema.safeParse({ ...input, options: numberOptions(4).slice(0, 23) }).success,
    ).toBe(false);
    expect(createGameSchema.safeParse({ ...input, options: numberOptions(4) }).success).toBe(true);
    expect(
      createGameSchema.safeParse({ ...input, options: [...numberOptions(4), "1"] }).success,
    ).toBe(false);
  });

  it("detects only enabled winning patterns from draws", () => {
    const card = Array.from({ length: 16 }, (_, index) => index);
    expect(winningRules(card, 4, [0, 1, 2, 3], ["row", "column", "full"])).toEqual(["row"]);
    expect(winningRules(card, 4, [3, 6, 9, 12], ["diagonal"])).toEqual(["diagonal"]);
    expect(winningRules(card, 4, [0, 4, 8, 12], ["column", "full"])).toEqual(["column"]);
    expect(winningRules(card, 4, card, ["row", "column", "diagonal", "full"])).toEqual([
      "row",
      "column",
      "diagonal",
      "full",
    ]);
  });
});
