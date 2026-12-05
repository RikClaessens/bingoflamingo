import { createFileRoute } from "@tanstack/react-router";
import { QuizScreen } from "../components/quiz-live";
export const Route = createFileRoute("/q/$quizId_/screen")({
  component: () => <QuizScreen id={Route.useParams().quizId} />,
  ssr: false,
});
