import { createFileRoute } from "@tanstack/react-router";
import { QuizPlayer } from "../components/quiz-live";
export const Route = createFileRoute("/q/$quizId")({
  component: () => <QuizPlayer id={Route.useParams().quizId} />,
  ssr: false,
});
