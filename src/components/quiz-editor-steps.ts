import type { QuizStep } from "../../shared/quiz";

type Question = Extract<QuizStep, { type: "question" }>;
export type EditorQuestion = Question & {
  id: string;
  sectionId?: string;
  showScoreboardAfter: boolean;
};
export type EditorSection = { type: "section"; id: string; title: string; collapsed: boolean };
export type EditorStep = EditorQuestion | EditorSection | Exclude<QuizStep, { type: "question" }>;

let nextId = 0;
const id = () => `editor-${++nextId}`;

export function newQuestion(
  questionType: "multiple-choice" | "open" = "multiple-choice",
  sectionId?: string,
): EditorQuestion {
  return {
    type: "question",
    id: id(),
    ...(sectionId ? { sectionId } : {}),
    ...(questionType === "open" ? { questionType } : {}),
    question: "",
    answers: questionType === "open" ? [""] : ["", "", "", ""],
    correct: 0,
    seconds: 30,
    showScoreboardAfter: true,
  };
}

export function newSection(): EditorSection {
  return { type: "section", id: id(), title: "", collapsed: false };
}

export function editableSteps(steps: QuizStep[]): EditorStep[] {
  const result: EditorStep[] = [];
  let section: EditorSection | undefined;
  let sectionEnd = 0;
  for (let i = 0; i < steps.length; i++) {
    if (i >= sectionEnd) section = undefined;
    const step = steps[i];
    if (step.type === "title" && step.sectionSize !== undefined) {
      section = { ...newSection(), title: step.title };
      sectionEnd = i + step.sectionSize + 1;
      result.push(section);
    } else if (step.type === "question") {
      const showScoreboardAfter =
        steps[i + 1]?.type === "scoreboard" && (!section || i + 1 < sectionEnd);
      result.push({
        ...step,
        id: id(),
        ...(section ? { sectionId: section.id } : {}),
        answers:
          step.questionType === "open"
            ? step.answers
            : Array.from({ length: 4 }, (_, index) => step.answers[index] ?? ""),
        showScoreboardAfter,
      });
      if (showScoreboardAfter) i++;
    } else result.push(step);
  }
  return result;
}

export function lastQuestionIndex(steps: EditorStep[]) {
  for (let index = steps.length - 1; index >= 0; index--) {
    if (steps[index].type === "question") return index;
  }
  return -1;
}

export function quizSteps(steps: EditorStep[]): QuizStep[] {
  const lastQuestion = lastQuestionIndex(steps);
  const result: QuizStep[] = [];
  let section: Extract<QuizStep, { type: "title" }> | undefined;
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    if (step.type === "section") {
      section = { type: "title", title: step.title, sectionSize: 0 };
      result.push(section);
    } else if (step.type === "question") {
      const { id: _id, sectionId, showScoreboardAfter, ...question } = step;
      if (!sectionId) section = undefined;
      if (question.questionType !== "open")
        question.answers = question.answers.slice(
          0,
          question.answers[3].trim() ? 4 : question.answers[2].trim() ? 3 : 2,
        );
      result.push(question);
      if (section) section.sectionSize = (section.sectionSize ?? 0) + 1;
      if (showScoreboardAfter && index !== lastQuestion) {
        result.push({ type: "scoreboard" });
        if (section) section.sectionSize = (section.sectionSize ?? 0) + 1;
      }
    } else {
      section = undefined;
      result.push(step);
    }
  }
  return result;
}

export function sectionEnd(steps: EditorStep[], index: number): number {
  const section = steps[index];
  if (section?.type !== "section") return index + 1;
  let end = index + 1;
  while (end < steps.length) {
    const entry = steps[end];
    if (entry.type !== "question" || entry.sectionId !== section.id) break;
    end++;
  }
  return end;
}

export function moveQuestion(
  steps: EditorStep[],
  questionId: string,
  destination: string,
): EditorStep[] {
  const source = steps.findIndex((step) => step.type === "question" && step.id === questionId);
  if (source < 0 || questionId === destination) return steps;
  const question = steps[source];
  if (question.type !== "question") return steps;
  const next = steps.filter((_, index) => index !== source);
  if (destination === "unsectioned") {
    const { sectionId: _sectionId, ...outside } = question;
    return [...next, outside];
  }
  const target = next.findIndex(
    (step) => (step.type === "section" || step.type === "question") && step.id === destination,
  );
  if (target < 0) return steps;
  const entry = next[target];
  if (entry.type === "section") {
    next.splice(sectionEnd(next, target), 0, { ...question, sectionId: entry.id });
  } else if (entry.type === "question") {
    const { sectionId: _sectionId, ...outside } = question;
    next.splice(target, 0, entry.sectionId ? { ...outside, sectionId: entry.sectionId } : outside);
  }
  return next;
}
