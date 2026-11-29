import { createFileRoute } from "@tanstack/react-router";
import { Organizer } from "../components/game";
export const Route = createFileRoute("/$gameId/organize")({ component: Page });
function Page() {
  const { gameId } = Route.useParams();
  return <Organizer id={gameId} />;
}
