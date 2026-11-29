export function cardCelebration(card: number[], size: number, marks: number[], marked: number) {
  const position = card.indexOf(marked);
  const selected = new Set(marks);
  if (position < 0 || !selected.has(marked)) return null;

  if (card.every((option) => selected.has(option))) {
    return { kind: "full" as const, options: card };
  }

  const row = card.slice(
    Math.floor(position / size) * size,
    (Math.floor(position / size) + 1) * size,
  );
  const column = card.filter((_, index) => index % size === position % size);
  const rowComplete = row.every((option) => selected.has(option));
  const columnComplete = column.every((option) => selected.has(option));
  if (rowComplete && columnComplete) {
    return { kind: "both" as const, options: [...new Set([...row, ...column])] };
  }
  if (rowComplete) return { kind: "row" as const, options: row };
  if (columnComplete) return { kind: "column" as const, options: column };
  return null;
}
