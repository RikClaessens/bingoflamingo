import { describe, expect, it } from "vitest";
import { cardCelebration } from "./card-celebration";

describe("card celebrations", () => {
  const card = Array.from({ length: 16 }, (_, index) => index);

  it("celebrates only a newly completed row or column", () => {
    expect(cardCelebration(card, 4, [0, 1, 2], 2)).toBeNull();
    expect(cardCelebration(card, 4, [0, 1, 2, 3], 3)).toEqual({
      kind: "row",
      options: [0, 1, 2, 3],
    });
    expect(cardCelebration(card, 4, [0, 4, 8, 12], 12)).toEqual({
      kind: "column",
      options: [0, 4, 8, 12],
    });
    expect(cardCelebration(card, 4, [0, 1, 2, 3, 5], 5)).toBeNull();
    expect(cardCelebration(card, 4, [0, 1, 2], 3)).toBeNull();
  });

  it("celebrates simultaneous lines and prioritizes a full card", () => {
    expect(cardCelebration(card, 4, [0, 1, 2, 3, 7, 11, 15], 3)).toEqual({
      kind: "both",
      options: [0, 1, 2, 3, 7, 11, 15],
    });
    expect(cardCelebration(card, 4, [...card, 999], 15)).toEqual({
      kind: "full",
      options: card,
    });
  });

  it.each([5, 6])("finds rows and columns on a %i-square card", (size) => {
    const largerCard = Array.from({ length: size * size }, (_, index) => index);
    const row = largerCard.slice(size, size * 2);
    const column = largerCard.filter((_, index) => index % size === size - 1);
    expect(cardCelebration(largerCard, size, row, row[row.length - 1])).toEqual({
      kind: "row",
      options: row,
    });
    expect(cardCelebration(largerCard, size, column, column[column.length - 1])).toEqual({
      kind: "column",
      options: column,
    });
  });
});
