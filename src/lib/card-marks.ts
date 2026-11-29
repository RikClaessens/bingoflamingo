export function cardMarksKey(gameId: string, card: number, round: number): string {
  const base = `bingoflamingo.marks.${gameId}.${card}`;
  return round === 0 ? base : `${base}.round.${round}`;
}

export function readCardMarks(raw: string | null, round: number): number[] {
  const saved: unknown = JSON.parse(raw ?? "[]");
  if (Array.isArray(saved)) {
    return round === 0 ? saved.filter((item): item is number => Number.isInteger(item)) : [];
  }
  if (
    typeof saved !== "object" ||
    saved === null ||
    !("round" in saved) ||
    typeof saved.round !== "number" ||
    !Number.isSafeInteger(saved.round) ||
    saved.round < 0 ||
    !("marks" in saved) ||
    !Array.isArray(saved.marks)
  ) {
    throw new Error("Invalid marks");
  }
  return saved.round === round
    ? saved.marks.filter((item): item is number => Number.isInteger(item))
    : [];
}
