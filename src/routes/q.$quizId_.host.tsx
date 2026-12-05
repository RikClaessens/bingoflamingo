import { createFileRoute } from "@tanstack/react-router";
import { QuizHost } from "../components/quiz-live";
export const Route = createFileRoute("/q/$quizId_/host")({
  component: () => <QuizHost id={Route.useParams().quizId} />,
  ssr: false,
});
