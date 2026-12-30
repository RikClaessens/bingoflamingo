import { describe, expect, it } from "vitest";
import {
  cardOptions,
  createGameSchema,
  minimumOptions,
  numberOptions,
  spotifyPlaylistIdFromUrl,
  spotifyTrackLabel,
  winningRules,
} from "./game";

describe("bingo cards", () => {
  const game = { id: "party", size: 4 as const, options: numberOptions(4) };

  it("generates stable, distinct cards with no repeated option", () => {
    const card = cardOptions(game, 1);
    expect(card).toEqual(cardOptions(game, 1));
    expect(card).not.toEqual(cardOptions(game, 2));
    expect(new Set(card).size).toBe(16);
    expect(() => cardOptions(game, 0)).toThrow();
  });

  it("preserves the original layout for games without a layout version", () => {
    expect(cardOptions(game, 1)).toEqual([
      4, 15, 8, 1, 0, 23, 20, 13, 9, 18, 16, 17, 10, 7, 21, 14,
    ]);
  });

  it.each([4, 5, 6] as const)(
    "keeps balanced size %i music cards stable, unique, and in range",
    (size) => {
      const balanced = {
        id: "balanced",
        size,
        options: numberOptions(size),
        names: ["A", "B", "C"],
        cardLayout: "balanced-music-v1" as const,
      };
      for (const cardNumber of [1, 2, 3, 4, 101]) {
        const card = cardOptions(balanced, cardNumber);
        expect(card).toEqual(cardOptions(balanced, cardNumber));
        expect(card).toHaveLength(size * size);
        expect(new Set(card).size).toBe(card.length);
        expect(card.every((index) => index >= 0 && index < balanced.options.length)).toBe(true);
      }
      expect(cardOptions(balanced, 1)).not.toEqual(cardOptions(balanced, 2));
    },
  );

  it.each([
    [4, 38],
    [5, 75],
    [6, 100],
  ] as const)("reduces full-card tie groups for size %i with %i songs", (size, pool) => {
    let balancedTies = 0;
    let legacyTies = 0;
    for (let index = 0; index < 300; index++) {
      const base = {
        id: `test-${index}`,
        size,
        options: Array.from({ length: pool }, (_, n) => `${n}`),
        names: Array(7).fill("Player"),
      };
      for (const layout of ["balanced-music-v1", undefined] as const) {
        const cards = Array.from({ length: 7 }, (_, n) =>
          Math.max(...cardOptions({ ...base, cardLayout: layout }, n + 1)),
        );
        const largestTie = Math.max(
          ...cards.map((value) => cards.filter((n) => n === value).length),
        );
        if (layout) balancedTies += largestTie;
        else legacyTies += largestTie;
      }
    }
    expect(balancedTies).toBeLessThan(legacyTies * 0.9);
  });

  it("accepts supported number ranges and rejects 50 numbers for 6×6 cards", () => {
    const input = {
      title: "Fun",
      type: "numbers",
      size: 5,
      options: [],
      rules: ["lines"],
      names: [],
    };
    for (const numberCount of [50, 75, 100]) {
      expect(createGameSchema.safeParse({ ...input, numberCount }).success).toBe(true);
    }
    expect(createGameSchema.safeParse({ ...input, numberCount: 60 }).success).toBe(false);
    expect(createGameSchema.safeParse({ ...input, size: 6, numberCount: 50 }).success).toBe(false);
    expect(createGameSchema.safeParse({ ...input, size: 6, numberCount: 75 }).success).toBe(true);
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

  it.each([4, 5, 6])("counts completed rows and columns on %i-square cards", (size) => {
    const card = Array.from({ length: size * size }, (_, index) => index);
    const twoRows = card.slice(0, size * 2);
    expect(winningRules(card, size, twoRows, ["row-2", "row-3", "column-2", "full"])).toEqual([
      "row-2",
    ]);
    const twoColumns = card.filter((_, index) => index % size < 2);
    expect(winningRules(card, size, twoColumns, ["column-2", "column-3", "row-2", "full"])).toEqual(
      ["column-2"],
    );
    expect(winningRules(card, size, twoRows.slice(1), ["row-2"])).toEqual([]);
    expect(winningRules(card, size, card.slice(0, -1), ["full"])).toEqual([]);
    expect(winningRules(card, size, card, ["full"])).toEqual(["full"]);
  });

  it("rejects row thresholds too large for the card", () => {
    const input = { title: "Fun", type: "numbers", size: 4, options: [], names: [] };
    expect(
      createGameSchema.safeParse({ ...input, rules: ["row-3", "column-3", "full"] }).success,
    ).toBe(true);
    expect(createGameSchema.safeParse({ ...input, rules: ["row-4"] }).success).toBe(false);
  });

  it("counts completed rows and columns together for combined line rules", () => {
    const card = Array.from({ length: 25 }, (_, index) => index);
    expect(winningRules(card, 5, card.slice(0, 10), ["lines-2", "lines-3"])).toEqual(["lines-2"]);
    const columns = card.filter((_, index) => index % 5 < 2);
    expect(winningRules(card, 5, columns, ["lines-2", "full"])).toEqual(["lines-2"]);
    const mixed = [
      ...new Set([...card.slice(0, 5), ...card.filter((_, index) => index % 5 === 0)]),
    ];
    expect(winningRules(card, 5, mixed, ["lines", "lines-2", "lines-3"])).toEqual([
      "lines",
      "lines-2",
    ]);
    const threeMixed = [...new Set([...mixed, ...card.filter((_, index) => index % 5 === 1)])];
    expect(winningRules(card, 5, threeMixed, ["lines-3", "lines-4", "row-2", "column-2"])).toEqual([
      "lines-3",
      "column-2",
    ]);
  });

  it("recognizes copied Spotify playlist URLs without accepting other resources or hosts", () => {
    const id = "3cEYpjA9oz9GiPac4AsH4n";
    expect(spotifyPlaylistIdFromUrl(`https://open.spotify.com/playlist/${id}?si=share`)).toBe(id);
    expect(spotifyPlaylistIdFromUrl(`https://open.spotify.com/intl-nl/playlist/${id}`)).toBe(id);
    expect(spotifyPlaylistIdFromUrl(`https://open.spotify.com/track/${id}`)).toBeUndefined();
    expect(
      spotifyPlaylistIdFromUrl(`https://open.spotify.com.example/playlist/${id}`),
    ).toBeUndefined();
  });

  it("accepts edited Spotify labels while requiring aligned metadata and enough unique songs", () => {
    const spotifyTracks = numberOptions(4).map((number, index) => ({
      id: String(index).padStart(22, "0"),
      title: `Song ${number}`,
      artists: ["Artist"],
    }));
    const input = {
      title: "Music",
      type: "spotify",
      size: 4,
      rules: ["lines"],
      names: [],
      playlistId: "3cEYpjA9oz9GiPac4AsH4n",
      spotifyTracks,
      options: spotifyTracks.map(spotifyTrackLabel),
    };
    expect(createGameSchema.safeParse(input).success).toBe(true);
    expect(
      createGameSchema.safeParse({
        ...input,
        options: ["A custom label", ...input.options.slice(1)],
      }).success,
    ).toBe(true);
    expect(
      createGameSchema.safeParse({ ...input, spotifyTracks: spotifyTracks.slice(1) }).success,
    ).toBe(false);
    expect(
      createGameSchema.safeParse({
        ...input,
        options: input.options.slice(1),
        spotifyTracks: spotifyTracks.slice(1),
      }).success,
    ).toBe(false);
  });
});
