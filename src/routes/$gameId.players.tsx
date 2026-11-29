import { createFileRoute } from "@tanstack/react-router";
import { Players } from "../components/game";
export const Route = createFileRoute("/$gameId/players")({ component: Page });
function Page() {
  const { gameId } = Route.useParams();
  return <Players id={gameId} />;
}
