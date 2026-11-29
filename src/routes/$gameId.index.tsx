import { createFileRoute } from "@tanstack/react-router";
import { GameLanding } from "../components/game";
export const Route = createFileRoute("/$gameId/")({ component: Page });
function Page() {
  const { gameId } = Route.useParams();
  return <GameLanding id={gameId} />;
}
