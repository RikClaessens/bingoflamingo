import { useState, type FormEvent, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CircleCheck,
  ChevronRight,
  FolderPlus,
  GripVertical,
  ListChecks,
  MessageSquareText,
  Presentation,
  Trash2,
} from "lucide-react";
import { AlertDialog, Popover } from "radix-ui";
import { createQuizSchema, youtubeClipSchema, type QuizInput } from "../../shared/quiz";
import { api } from "../lib/api";
import { useLanguage } from "../lib/language";
import { saveQuiz } from "./home";
import { YouTubeClip } from "./youtube-clip";
import {
  editableSteps,
  lastQuestionIndex,
  moveQuestion,
  newQuestion,
  newSection,
  quizSteps,
  sectionEnd,
  type EditorStep,
} from "./quiz-editor-steps";

function DragHandle({ id }: { id: string }) {
  const { t } = useLanguage();
  const { attributes, listeners, setNodeRef } = useDraggable({ id });
  return (
    <button
      ref={setNodeRef}
      type="button"
      className="icon-button quiz-drag-handle"
      {...attributes}
      {...listeners}
      aria-label={t("Drag question")}
    >
      <GripVertical size={18} aria-hidden="true" />
    </button>
  );
}

function DropPanel({
  id,
  className,
  children,
  disabled = false,
}: {
  id: string;
  className: string;
  children: ReactNode;
  disabled?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled });
  return (
    <section ref={setNodeRef} className={`${className}${isOver ? " quiz-drop-active" : ""}`}>
      {children}
    </section>
  );
}

function OutsideDrop() {
  const { t } = useLanguage();
  const { setNodeRef, isOver } = useDroppable({ id: "unsectioned" });
  return (
    <div ref={setNodeRef} className={`quiz-drop-outside${isOver ? " quiz-drop-active" : ""}`}>
      {t("Drop here to move outside sections")}
    </div>
  );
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
    existing ? editableSteps(existing.input.steps) : [newQuestion()],
  );
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stepCount = quizSteps(steps).length;
  const lastQuestion = lastQuestionIndex(steps);
  const draggedQuestion = steps.find((step) => step.type === "question" && step.id === draggingId);
  function replace(index: number, step: EditorStep) {
    setSteps((current) => current.map((entry, i) => (i === index ? step : entry)));
  }
  function moved(index: number, offset: number) {
    const next = [...steps];
    const step = next[index];
    if (step.type === "question" && step.sectionId) {
      const other = next[index + offset];
      if (other?.type !== "question" || other.sectionId !== step.sectionId) return next;
      [next[index], next[index + offset]] = [other, step];
      return next;
    }
    const starts = next
      .map((entry, i) => (entry.type === "question" && entry.sectionId ? -1 : i))
      .filter((i) => i >= 0);
    const position = starts.indexOf(index);
    const otherPosition = position + offset;
    if (position < 0 || otherPosition < 0 || otherPosition >= starts.length) return next;
    const from = starts[Math.min(position, otherPosition)];
    const middle = starts[Math.max(position, otherPosition)];
    const end = starts[Math.max(position, otherPosition) + 1] ?? next.length;
    next.splice(from, end - from, ...next.slice(middle, end), ...next.slice(from, middle));
    return next;
  }
  function canMove(index: number, offset: number) {
    const next = moved(index, offset);
    return next.some((entry, i) => entry !== steps[i]) && quizSteps(next).length <= 50;
  }
  function addQuestion(questionType: "multiple-choice" | "open", sectionId?: string) {
    const next = [...steps];
    const sectionIndex = sectionId
      ? next.findIndex((step) => step.type === "section" && step.id === sectionId)
      : -1;
    const insertAt = sectionIndex < 0 ? next.length : sectionEnd(next, sectionIndex);
    const added = newQuestion(questionType, sectionId);
    next.splice(insertAt, 0, added);
    if (quizSteps(next).length > 50 && lastQuestion >= 0) {
      const previous = steps[lastQuestion];
      const candidate =
        previous.type === "question" && next.indexOf(previous) !== lastQuestionIndex(next)
          ? previous
          : added;
      const at = next.indexOf(candidate);
      next[at] = { ...candidate, showScoreboardAfter: false };
    }
    if (quizSteps(next).length <= 50) setSteps(next);
  }
  function dragEnd(event: DragEndEvent) {
    setDraggingId(null);
    if (!event.over) return;
    const destination = String(event.over.id);
    const next = moveQuestion(steps, String(event.active.id), destination).map((step) =>
      step.type === "section" && step.id === destination ? { ...step, collapsed: false } : step,
    );
    if (quizSteps(next).length > 50) {
      setError(t("A quiz can have at most 50 steps, including scoreboards."));
      return;
    }
    setError("");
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
      ) {
        setSteps((current) =>
          current.map((step) => (step.type === "section" ? { ...step, collapsed: false } : step)),
        );
        throw new Error(t("Fill in answer C before adding answer D."));
      }
      const parsed = createQuizSchema.safeParse({ title, mode, steps: quizSteps(steps) });
      if (!parsed.success) {
        setSteps((current) =>
          current.map((step) => (step.type === "section" ? { ...step, collapsed: false } : step)),
        );
        throw parsed.error;
      }
      const input = parsed.data;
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
        <DndContext
          sensors={sensors}
          collisionDetection={(args) =>
            args.pointerCoordinates ? pointerWithin(args) : closestCenter(args)
          }
          onDragStart={(event) => setDraggingId(String(event.active.id))}
          onDragCancel={() => setDraggingId(null)}
          onDragEnd={dragEnd}
        >
          {steps.map((step, index) => {
            if (step.type === "section") {
              return (
                <DropPanel id={step.id} className="panel stack quiz-section" key={step.id}>
                  <div className="quiz-step-head">
                    <button
                      type="button"
                      className="quiz-section-toggle"
                      aria-expanded={!step.collapsed}
                      onClick={() => replace(index, { ...step, collapsed: !step.collapsed })}
                    >
                      {step.collapsed ? <ChevronRight size={20} /> : <ChevronDown size={20} />}
                      {step.title || t("New section")}
                    </button>
                    <div className="quiz-step-actions">
                      <button
                        type="button"
                        className="icon-button"
                        disabled={!canMove(index, -1)}
                        onClick={() => setSteps(moved(index, -1))}
                        aria-label={t("Move section up")}
                      >
                        <ArrowUp size={18} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        disabled={!canMove(index, 1)}
                        onClick={() => setSteps(moved(index, 1))}
                        aria-label={t("Move section down")}
                      >
                        <ArrowDown size={18} />
                      </button>
                      <AlertDialog.Root>
                        <AlertDialog.Trigger asChild>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={t("Remove section")}
                          >
                            <Trash2 size={18} />
                          </button>
                        </AlertDialog.Trigger>
                        <AlertDialog.Portal>
                          <AlertDialog.Overlay className="dialog-overlay" />
                          <AlertDialog.Content className="dialog stack">
                            <AlertDialog.Title asChild>
                              <h2>{t("Remove section?")}</h2>
                            </AlertDialog.Title>
                            <AlertDialog.Description>
                              {t("This removes the section and all its questions.")}
                            </AlertDialog.Description>
                            <div className="dialog-actions">
                              <AlertDialog.Cancel asChild>
                                <button type="button" className="secondary">
                                  {t("Cancel")}
                                </button>
                              </AlertDialog.Cancel>
                              <AlertDialog.Action asChild>
                                <button
                                  type="button"
                                  className="primary"
                                  onClick={() =>
                                    setSteps((current) => {
                                      const start = current.findIndex(
                                        (entry) => entry.type === "section" && entry.id === step.id,
                                      );
                                      return start < 0
                                        ? current
                                        : [
                                            ...current.slice(0, start),
                                            ...current.slice(sectionEnd(current, start)),
                                          ];
                                    })
                                  }
                                >
                                  {t("Remove section")}
                                </button>
                              </AlertDialog.Action>
                            </div>
                          </AlertDialog.Content>
                        </AlertDialog.Portal>
                      </AlertDialog.Root>
                    </div>
                  </div>
                  {!step.collapsed && (
                    <>
                      <label>
                        {t("Round name")}
                        <input
                          required
                          maxLength={200}
                          value={step.title}
                          onChange={(event) =>
                            replace(index, { ...step, title: event.target.value })
                          }
                        />
                      </label>
                      <div className="choice-row">
                        <button
                          type="button"
                          className="secondary"
                          disabled={stepCount >= 50}
                          onClick={() => addQuestion("multiple-choice", step.id)}
                        >
                          <ListChecks size={18} aria-hidden="true" />
                          {t("Add multiple-choice question")}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={stepCount >= 50}
                          onClick={() => addQuestion("open", step.id)}
                        >
                          <MessageSquareText size={18} aria-hidden="true" />
                          {t("Add open question")}
                        </button>
                      </div>
                    </>
                  )}
                </DropPanel>
              );
            }
            if (
              step.type === "question" &&
              step.sectionId &&
              steps.some(
                (entry) =>
                  entry.type === "section" && entry.id === step.sectionId && entry.collapsed,
              )
            )
              return null;
            return (
              <DropPanel
                id={step.type === "question" ? step.id : `slide-${index}`}
                disabled={step.type !== "question"}
                className={`panel stack${step.type === "question" && step.sectionId ? " quiz-section-question" : ""}`}
                key={step.type === "question" ? step.id : index}
              >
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
                    {step.type === "question" && <DragHandle id={step.id} />}
                    <button
                      type="button"
                      className="icon-button"
                      disabled={!canMove(index, -1)}
                      onClick={() => setSteps(moved(index, -1))}
                      aria-label={t("Move up")}
                    >
                      <ArrowUp size={18} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      disabled={!canMove(index, 1)}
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
                          onClick={() =>
                            replace(index, { ...step, answers: [...step.answers, ""] })
                          }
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
                                    onChange={() =>
                                      replace(index, { ...step, correct: answerIndex })
                                    }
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
                          <small>
                            {t("A quiz can have at most 50 steps, including scoreboards.")}
                          </small>
                        )}
                      </>
                    )}
                  </>
                )}
              </DropPanel>
            );
          })}
          {draggingId && <OutsideDrop />}
          <DragOverlay>
            {draggingId && (
              <div className="quiz-drag-preview">
                <GripVertical size={18} aria-hidden="true" />
                {draggedQuestion?.type === "question" && draggedQuestion.question
                  ? draggedQuestion.question
                  : t("Question")}
              </div>
            )}
          </DragOverlay>
        </DndContext>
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
          <button
            type="button"
            className="secondary"
            disabled={stepCount >= 50}
            onClick={() => setSteps([...steps, newSection()])}
          >
            <FolderPlus size={18} aria-hidden="true" />
            {t("Add section")}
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
