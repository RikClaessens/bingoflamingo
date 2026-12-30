import { createFileRoute } from "@tanstack/react-router";
import { BingoCreate, type BingoChoice } from "../components/home";

export function validateBingoSearch(search: Record<string, unknown>): { type: BingoChoice } {
  return { type: search.type === "music" || search.type === "custom" ? search.type : "numbers" };
}

export const Route = createFileRoute("/bingo/create")({
  validateSearch: validateBingoSearch,
  component: CreatePage,
  ssr: false,
});

function CreatePage() {
  const { type } = Route.useSearch();
  return <BingoCreate initialType={type} />;
}
