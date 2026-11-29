import { describe, expect, it } from "vitest";
import { cardMarksKey, readCardMarks } from "./card-marks";

describe("card marks by round", () => {
  it("preserves legacy marks until the first reset", () => {
    expect(readCardMarks("[1,2]", 0)).toEqual([1, 2]);
    expect(readCardMarks("[1,2]", 1)).toEqual([]);
  });

  it("only restores marks for the current round", () => {
    const saved = JSON.stringify({ round: 2, marks: [1, 3] });
    expect(readCardMarks(saved, 2)).toEqual([1, 3]);
    expect(readCardMarks(saved, 3)).toEqual([]);
    expect(() => readCardMarks('{"round":2}', 2)).toThrow("Invalid marks");
  });

  it("uses separate storage keys so a stale tab cannot overwrite a new round", () => {
    expect(cardMarksKey("game", 1, 0)).toBe("bingoflamingo.marks.game.1");
    expect(cardMarksKey("game", 1, 1)).toBe("bingoflamingo.marks.game.1.round.1");
    expect(cardMarksKey("game", 1, 2)).not.toBe(cardMarksKey("game", 1, 1));
  });
});
