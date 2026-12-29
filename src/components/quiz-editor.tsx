import { useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CircleCheck,
  ListChecks,
  MessageSquareText,
  Presentation,
  Trash2,
} from "lucide-react";
import { Popover } from "radix-ui";
import {
  createQuizSchema,
  youtubeClipSchema,
  type QuizInput,
  type QuizStep,
} from "../../shared/quiz";
import { api } from "../lib/api";
import { useLanguage } from "../lib/language";
import { saveQuiz } from "./home";
import { YouTubeClip } from "./youtube-clip";

type EditorQuestion = Extract<QuizStep, { type: "question" }> & { showScoreboardAfter: boolean };
type EditorStep = Exclude<QuizStep, { type: "question" }> | EditorQuestion;

const question = (
  questionType: "multiple-choice" | "open" = "multiple-choice",
): EditorQuestion => ({
  type: "question",
  ...(questionType === "open" ? { questionType } : {}),
  question: "",
  answers: questionType === "open" ? [""] : ["", "", "", ""],
  correct: 0,
  seconds: 30,
  showScoreboardAfter: true,
});

function editableSteps(steps: QuizStep[]): EditorStep[] {
  const result: EditorStep[] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (step.type === "question") {
      const showScoreboardAfter = steps[i + 1]?.type === "scoreboard";
      result.push({
        ...step,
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

function lastQuestionIndex(steps: EditorStep[]) {
  for (let index = steps.length - 1; index >= 0; index--) {
    if (steps[index].type === "question") return index;
  }
  return -1;
}

function quizSteps(steps: EditorStep[]): QuizStep[] {
  const lastQuestion = lastQuestionIndex(steps);
  return steps.flatMap((step, index): QuizStep[] => {
    if (step.type !== "question") return [step];
    const { showScoreboardAfter, ...question } = step;
    if (question.questionType !== "open")
      question.answers = question.answers.slice(
        0,
        question.answers[3].trim() ? 4 : question.answers[2].trim() ? 3 : 2,
      );
    return showScoreboardAfter && index !== lastQuestion
      ? [question, { type: "scoreboard" }]
      : [question];
  });
}

function QuestionTimeLimit({
  seconds,
  onChange,
}: {
  seconds: number;
  onChange: (seconds: number) => void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <div className="quiz-time-limit">
      <span className="quiz-field-label">{t("Time limit (seconds)")}</span>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="quiz-time-trigger"
            aria-label={t("Time limit: {seconds} seconds", { seconds })}
          >
            {seconds} {t("seconds")} <ChevronDown size={18} aria-hidden="true" />
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="dropdown-content quiz-time-menu"
            sideOffset={8}
            align="start"
            aria-label={t("Time limit (seconds)")}
          >
            <div className="quiz-time-presets">
              {[5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300].map((value) => (
                <button
                  type="button"
                  className="dropdown-item quiz-time-option"
                  aria-pressed={seconds === value}
                  key={value}
                  onClick={() => {
                    onChange(value);
                    setOpen(false);
                  }}
                >
                  {value} {t("seconds")}
                  {seconds === value && <Check size={16} aria-hidden="true" />}
                </button>
              ))}
            </div>
            <label>
              {t("Custom seconds")}
              <input
                type="number"
                min={5}
                max={300}
                required
                value={seconds}
                onChange={(event) => onChange(Number(event.target.value))}
              />
            </label>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

export function QuizEditor({
  existing,
}: {
  existing?: { id: string; token: string; input: QuizInput };
}) {
  const { t, errorMessage } = useLanguage();
  const [title, setTitle] = useState(existing?.input.title ?? "");
  const [mode, setMode] = useState<"timed" | "correct">(existing?.input.mode ?? "timed");
  const [steps, setSteps] = useState<EditorStep[]>(() =>
    existing ? editableSteps(existing.input.steps) : [question()],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stepCount = quizSteps(steps).length;
  const lastQuestion = lastQuestionIndex(steps);
  function replace(index: number, step: EditorStep) {
    setSteps((current) => current.map((entry, i) => (i === index ? step : entry)));
  }
  function moved(index: number, offset: number) {
    const next = [...steps];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    return next;
  }
  function addQuestion(questionType: "multiple-choice" | "open") {
    const next = [...steps, question(questionType)];
    if (quizSteps(next).length > 50 && lastQuestion >= 0) {
      const previous = next[lastQuestion];
      if (previous.type === "question")
        next[lastQuestion] = { ...previous, showScoreboardAfter: false };
    }
    setSteps(next);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (!steps.length) throw new Error(t("Add at least one step."));
      if (
        steps.some(
          (step) =>
            step.type === "question" &&
            step.questionType !== "open" &&
            !step.answers[2].trim() &&
            step.answers[3].trim(),
        )
      )
        throw new Error(t("Fill in answer C before adding answer D."));
      const input = createQuizSchema.parse({ title, mode, steps: quizSteps(steps) });
      const { id, token } = existing ?? (await api.createQuiz(input));
      if (existing) await api.updateQuiz(id, token, input);
      try {
        saveQuiz({ id, token, title: input.title });
      } catch {
        alert(t("Your browser could not save this game. Bookmark your organizer link."));
      }
      window.location.assign(`/q/${id}/host#${token}`);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container quiz-editor stack">
      <div>
        <p className="quiz-eyebrow">{t("Quiz")}</p>
        <h1>{t(existing ? "Edit quiz" : "Build your quiz")}</h1>
      </div>
      <form className="stack" onSubmit={submit}>
        <section className="panel stack">
          <label>
            {t("Quiz title")}
            <input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <fieldset>
            <legend>{t("Scoring")}</legend>
            <div className="choice-row">
              <button
                type="button"
                className={`choice ${mode === "timed" ? "selected" : ""}`}
                aria-pressed={mode === "timed"}
                onClick={() => setMode("timed")}
              >
                {t("Fast answers (up to 1000 points)")}
              </button>
              <button
                type="button"
                className={`choice ${mode === "correct" ? "selected" : ""}`}
                aria-pressed={mode === "correct"}
                onClick={() => setMode("correct")}
              >
                {t("Count correct answers")}
              </button>
            </div>
          </fieldset>
        </section>
        <h2>{t("Quiz steps")}</h2>
        {steps.map((step, index) => (
          <section className="panel stack" key={index}>
            <div className="quiz-step-head">
              <h3>
                {index + 1}.{" "}
                {t(
                  step.type === "question"
                    ? "Question"
                    : step.type === "title"
                      ? "Title slide"
                      : "Scoreboard",
                )}
              </h3>
              <div className="quiz-step-actions">
                <button
                  type="button"
                  className="icon-button"
                  disabled={index === 0 || quizSteps(moved(index, -1)).length > 50}
                  onClick={() => setSteps(moved(index, -1))}
                  aria-label={t("Move up")}
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  disabled={index === steps.length - 1 || quizSteps(moved(index, 1)).length > 50}
                  onClick={() => setSteps(moved(index, 1))}
                  aria-label={t("Move down")}
                >
                  <ArrowDown size={18} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setSteps(steps.filter((_, i) => i !== index))}
                  aria-label={t("Remove step")}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </div>
            {step.type === "title" && (
              <label>
                {t("Slide title")}
                <input
                  required
                  maxLength={200}
                  value={step.title}
                  onChange={(e) => replace(index, { ...step, title: e.target.value })}
                />
              </label>
            )}
            {step.type === "question" && (
              <>
                <fieldset>
                  <legend>{t("Question type")}</legend>
                  <div className="choice-row">
                    {(["multiple-choice", "open"] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        className={`choice ${(step.questionType ?? "multiple-choice") === kind ? "selected" : ""}`}
                        aria-pressed={(step.questionType ?? "multiple-choice") === kind}
                        onClick={() => {
                          if ((step.questionType ?? "multiple-choice") !== kind)
                            replace(index, {
                              ...step,
                              questionType: kind,
                              answers: kind === "open" ? [""] : ["", "", "", ""],
                              correct: 0,
                            });
                        }}
                      >
                        {t(kind === "open" ? "Open question" : "Multiple choice")}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label>
                  {t("Question")}
                  <input
                    required
                    maxLength={200}
                    value={step.question}
                    onChange={(e) => replace(index, { ...step, question: e.target.value })}
                  />
                </label>
                {step.questionType === "open" ? (
                  <fieldset>
                    <legend>{t("Accepted correct answers")}</legend>
                    <div className="quiz-answer-editor">
                      {step.answers.map((answer, answerIndex) => (
                        <div className="quiz-answer-input-row" key={answerIndex}>
                          <label>
                            {t("Accepted answer {number}", { number: answerIndex + 1 })}
                            <input
                              required
                              maxLength={200}
                              value={answer}
                              onChange={(event) => {
                                const answers = [...step.answers];
                                answers[answerIndex] = event.target.value;
                                replace(index, { ...step, answers });
                              }}
                            />
                          </label>
                          {step.answers.length > 1 && (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={t("Remove accepted answer")}
                              onClick={() =>
                                replace(index, {
                                  ...step,
                                  answers: step.answers.filter((_, i) => i !== answerIndex),
                                })
                              }
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="secondary quiz-add-accepted-answer"
                      disabled={step.answers.length >= 100}
                      onClick={() => replace(index, { ...step, answers: [...step.answers, ""] })}
                    >
                      <CircleCheck size={18} aria-hidden="true" />
                      {t("Add accepted answer")}
                    </button>
                  </fieldset>
                ) : (
                  <fieldset>
                    <legend>{t("Choose the correct answer")}</legend>
                    <div className="quiz-answer-editor">
                      {step.answers.map((answer, answerIndex) => (
                        <div
                          className={`quiz-answer-field ${step.correct === answerIndex ? "is-correct" : ""}`}
                          key={answerIndex}
                        >
                          <label htmlFor={`quiz-answer-${index}-${answerIndex}`}>
                            {t("Answer {letter}", { letter: "ABCD"[answerIndex] })}
                            {step.correct === answerIndex && (
                              <span className="quiz-correct-tag">{t("Correct")}</span>
                            )}
                          </label>
                          <div className="quiz-answer-input-row">
                            <input
                              id={`quiz-answer-${index}-${answerIndex}`}
                              required={answerIndex < 2}
                              maxLength={200}
                              value={answer}
                              onChange={(e) => {
                                const answers = [...step.answers] as typeof step.answers;
                                answers[answerIndex] = e.target.value;
                                replace(index, { ...step, answers });
                              }}
                            />
                            <label className="quiz-correct-choice">
                              <input
                                type="radio"
                                name={`quiz-correct-${index}`}
                                checked={step.correct === answerIndex}
                                onChange={() => replace(index, { ...step, correct: answerIndex })}
                                aria-label={t("Mark answer {letter} as correct", {
                                  letter: "ABCD"[answerIndex],
                                })}
                              />
                              <span className="quiz-correct-check" aria-hidden="true">
                                <Check size={16} />
                              </span>
                            </label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </fieldset>
                )}
                <QuestionTimeLimit
                  seconds={step.seconds}
                  onChange={(seconds) => replace(index, { ...step, seconds })}
                />
                <label className="quiz-clip-toggle">
                  <input
                    type="checkbox"
                    checked={!!step.clip}
                    onChange={(event) =>
                      replace(index, {
                        ...step,
                        clip: event.target.checked
                          ? { url: "", start: 0, duration: 10 }
                          : undefined,
                      })
                    }
                  />
                  {t("Show a YouTube fragment before the correct answer")}
                </label>
                {step.clip && (
                  <div className="stack">
                    <label>
                      {t("YouTube video URL")}
                      <input
                        type="url"
                        required
                        maxLength={2048}
                        value={step.clip.url}
                        onChange={(event) =>
                          replace(index, {
                            ...step,
                            clip: { ...step.clip!, url: event.target.value },
                          })
                        }
                      />
                    </label>
                    <label>
                      {t("Start time (seconds)")}
                      <input
                        type="number"
                        min={0}
                        max={10000000}
                        step={1}
                        required
                        value={step.clip.start}
                        onChange={(event) =>
                          replace(index, {
                            ...step,
                            clip: { ...step.clip!, start: Number(event.target.value) },
                          })
                        }
                      />
                    </label>
                    <label>
                      {t("Fragment duration (seconds)")}
                      <input
                        type="number"
                        min={1}
                        max={86400}
                        step={1}
                        required
                        value={step.clip.duration}
                        onChange={(event) =>
                          replace(index, {
                            ...step,
                            clip: { ...step.clip!, duration: Number(event.target.value) },
                          })
                        }
                      />
                    </label>
                    {youtubeClipSchema.safeParse(step.clip).success && (
                      <>
                        <strong>{t("Preview")}</strong>
                        <YouTubeClip clip={step.clip} />
                      </>
                    )}
                  </div>
                )}
                {index !== lastQuestion && (
                  <>
                    <label className="quiz-scoreboard-toggle">
                      <input
                        type="checkbox"
                        checked={step.showScoreboardAfter}
                        disabled={!step.showScoreboardAfter && stepCount >= 50}
                        onChange={(event) =>
                          replace(index, { ...step, showScoreboardAfter: event.target.checked })
                        }
                      />
                      {t("Show scoreboard after this question")}
                    </label>
                    {!step.showScoreboardAfter && stepCount >= 50 && (
                      <small>{t("A quiz can have at most 50 steps, including scoreboards.")}</small>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        ))}
        <div className="choice-row">
          <button
            type="button"
            className="secondary"
            disabled={stepCount >= 50}
            onClick={() => addQuestion("multiple-choice")}
          >
            <ListChecks size={18} aria-hidden="true" />
            {t("Add multiple-choice question")}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={stepCount >= 50}
            onClick={() => addQuestion("open")}
          >
            <MessageSquareText size={18} aria-hidden="true" />
            {t("Add open question")}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={stepCount >= 50}
            onClick={() => setSteps([...steps, { type: "title", title: "" }])}
          >
            <Presentation size={18} aria-hidden="true" />
            {t("Add title slide")}
          </button>
        </div>
        {stepCount >= 49 && (
          <small>{t("A quiz can have at most 50 steps, including scoreboards.")}</small>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? t("Creating…") : t(existing ? "Save quiz" : "Make quiz available")}
        </button>
      </form>
    </div>
  );
}
