import { createFileRoute } from "@tanstack/react-router";
import { BingoCreate } from "../components/home";
export const Route = createFileRoute("/bingo/create")({ component: BingoCreate, ssr: false });
