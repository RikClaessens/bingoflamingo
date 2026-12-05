import { createFileRoute } from "@tanstack/react-router";
import { QuizEditor } from "../components/quiz-editor";
export const Route = createFileRoute("/quiz/create")({ component: QuizEditor, ssr: false });
