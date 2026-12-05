import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { QuizEditor } from "../components/quiz-editor";
import { useQuizLive } from "../lib/quiz-live";
import { useLanguage } from "../lib/language";

export const Route = createFileRoute("/q/$quizId_/edit")({
  component: EditQuiz,
  ssr: false,
});
function EditQuiz() {
  const { quizId } = Route.useParams();
  const { t, errorMessage } = useLanguage();
  const [token] = useState(() => window.location.hash.slice(1));
  const { quiz, error } = useQuizLive(quizId, "host", token);
  if (!token)
    return (
      <div className="container panel">
        {t("You need your secret quizmaster link to control this quiz.")}
      </div>
    );
  if (!quiz)
    return (
      <div className="container panel" role="status">
        {error ? errorMessage(new Error(error)) : t("Loading…")}
      </div>
    );
  return (
    <QuizEditor
      existing={{
        id: quizId,
        token,
        input: { title: quiz.title, mode: quiz.mode, steps: quiz.steps },
      }}
    />
  );
}
