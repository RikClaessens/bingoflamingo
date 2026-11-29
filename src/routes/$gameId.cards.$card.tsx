import { createFileRoute } from "@tanstack/react-router";
import { Card } from "../components/game";
export const Route = createFileRoute("/$gameId/cards/$card")({ component: Page });
function Page() {
  const { gameId, card } = Route.useParams();
  return <Card id={gameId} number={card} />;
}
