import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Avatar, Style } from "@dicebear/core";
import critters from "@dicebear/styles/critters.json";
import { Fireworks } from "fireworks-js";
import { Crown } from "lucide-react";
import { Dialog } from "radix-ui";
import {
  answersStart,
  defaultAnswerDelay,
  maxAnswerDelay,
  normalizeOpenAnswer,
  openAnswerGroups,
  quizAnswerDelay,
  type OrganizerQuiz,
  type PublicQuiz,
  type QuizScoreboard,
} from "../../shared/quiz";
import { api } from "../lib/api";
import { useLanguage } from "../lib/language";
import { useQuizLive } from "../lib/quiz-live";
import { CopyLink } from "./copy-link";
import { YouTubeClip } from "./youtube-clip";

const avatarStyle = new Style(critters);
function Critter({ id }: { id: string }) {
  const uri = useMemo(
    () =>
      new Avatar(avatarStyle, {
        seed: id,
        size: 96,
        borderRadius: 50,
        animation: true,
        blinkAnimationSpeed: 2,
        bobAnimationSpeed: 3,
        swayAnimationSpeed: 5,
        animationRespectReducedMotion: true,
      }).toDataUri(),
    [id],
  );
  return <img src={uri} alt="" />;
}
function useServerTime(serverNow: number) {
  const [offset, setOffset] = useState(() => Date.now() - serverNow);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setOffset(Date.now() - serverNow);
  }, [serverNow]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  return now - offset;
}
function Leaderboard({
  players,
  compact = false,
}: {
  players: { id: string; name: string; score?: number }[];
  compact?: boolean;
}) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const sorted = [...players].sort(
    (a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name),
  );
  const shown = compact && !expanded ? sorted.slice(0, 5) : sorted;
  return (
    <div className="quiz-leaderboard">
      {shown.length ? (
        shown.map((player, index) => (
          <div className={`quiz-rank${index === 0 ? " quiz-rank-leader" : ""}`} key={player.id}>
            <strong>{index + 1}</strong>
            {index === 0 && <Crown size={19} aria-hidden="true" />}
            <Critter id={player.id} />
            <span>{player.name}</span>
            <b>{player.score ?? 0}</b>
          </div>
        ))
      ) : (
        <p>{t("No players yet")}</p>
      )}
      {compact && sorted.length > 5 && (
        <button className="secondary" type="button" onClick={() => setExpanded(!expanded)}>
          {expanded ? t("Show less") : t("Show all")}
        </button>
      )}
    </div>
  );
}
function RankChange({ change }: { change: number }) {
  const { t } = useLanguage();
  if (!change) return null;
  const count = Math.abs(change);
  const label =
    change > 0
      ? count === 1
        ? "{count} place up"
        : "{count} places up"
      : count === 1
        ? "{count} place down"
        : "{count} places down";
  return (
    <small
      className={change > 0 ? "quiz-rank-up" : "quiz-rank-down"}
      aria-label={t(label, { count })}
    >
      {change > 0 ? "▲" : "▼"} {count}
    </small>
  );
}
function useScoreboardTime(
  scoreboard: QuizScoreboard | undefined,
  serverNow: number,
  duration: number,
) {
  const [now, setNow] = useState(serverNow);
  const offset = useRef(Date.now() - serverNow);
  useEffect(() => {
    offset.current = Date.now() - serverNow;
    setNow((current) => Math.max(current, serverNow));
  }, [serverNow]);
  useEffect(() => {
    if (!scoreboard || duration === 0) return;
    let frame: number;
    const tick = () => {
      const time = Date.now() - offset.current;
      setNow((current) => Math.max(current, time));
      if (time < scoreboard.startedAt + duration) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [scoreboard?.startedAt, duration]);
  return now;
}

function PodiumFireworks() {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const fireworks = new Fireworks(container.current, {
      sound: { enabled: false },
      intensity: 30,
      delay: { min: 20, max: 40 },
      rocketsPoint: { min: 5, max: 95 },
    });
    fireworks.start();
    return () => fireworks.stop(true);
  }, []);
  return <div ref={container} className="quiz-fireworks" aria-hidden="true" />;
}

function spring(progress: number) {
  return progress >= 1 ? 1 : 1 - Math.exp(-6 * progress) * Math.cos(10 * progress);
}

function FinalPodium({ quiz }: { quiz: PublicQuiz }) {
  const { t } = useLanguage();
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const now = useScoreboardTime(quiz.scoreboard, quiz.serverNow, reducedMotion ? 0 : 5500);
  const elapsed = quiz.scoreboard ? Math.max(0, now - quiz.scoreboard.startedAt) : 5500;
  const players = [
    ...(quiz.scoreboard?.current ?? quiz.players.map((p) => ({ ...p, score: p.score ?? 0 }))),
  ].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return (
    <div className="quiz-podium">
      {players.length > 0 && !reducedMotion && elapsed > 4000 && <PodiumFireworks />}
      {[0, 1, 2].map((index) => {
        const player = players[index];
        const stage = reducedMotion
          ? 1
          : Math.max(0, Math.min(1, (elapsed - (4000 - index * 1500)) / 1500));
        const jump = spring(stage);
        const dust = (stage - 0.4) / 0.4;
        const impact = dust > 0 && dust < 1 ? Math.sin(Math.PI * dust) : 0;
        return (
          <div className={`quiz-podium-place quiz-podium-place-${index + 1}`} key={index}>
            <div
              className="quiz-podium-person"
              style={{
                opacity: stage > 0 ? 1 : 0,
                transform: `translateY(${(1 - jump) * 100}%)`,
              }}
              aria-hidden={stage === 0 || !player}
            >
              {player && (
                <>
                  <Critter id={player.id} />
                  <strong>{player.name}</strong>
                  <span>
                    {player.score} {t("Points")}
                  </span>
                </>
              )}
            </div>
            {player && !reducedMotion && impact > 0 && (
              <div
                className="quiz-podium-dust"
                style={{
                  opacity: 1 - dust,
                  transform: `translate(-50%, 50%) scale(${0.7 + dust * 0.8})`,
                }}
                aria-hidden="true"
              />
            )}
            <div
              className="quiz-podium-block"
              style={{ transform: `scaleY(${1 - impact * 0.05})` }}
            >
              {index + 1}
            </div>
          </div>
        );
      })}
      {!players.length && <p className="quiz-podium-empty">{t("No players yet")}</p>}
    </div>
  );
}

function AnimatedLeaderboard({ quiz, screen }: { quiz: PublicQuiz; screen: boolean }) {
  const { t } = useLanguage();
  const scoreboard = quiz.scoreboard;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const now = useScoreboardTime(
    scoreboard,
    quiz.serverNow,
    quiz.phase === "finished" ? 0 : reducedMotion ? 1000 : 2500,
  );
  const progress =
    scoreboard && quiz.phase !== "finished"
      ? reducedMotion
        ? Number(now >= scoreboard.startedAt + 1000)
        : Math.max(0, Math.min(1, (now - scoreboard.startedAt - 1000) / 1500))
      : 1;
  const smooth = progress * progress * (3 - 2 * progress);
  const movement = spring(progress);
  const byScore = (a: { score: number; name: string }, b: { score: number; name: string }) =>
    b.score - a.score || a.name.localeCompare(b.name);
  const current = scoreboard?.current ?? quiz.players.map((p) => ({ ...p, score: p.score ?? 0 }));
  const finalOrder = [...current].sort(byScore);
  const previous = [...(scoreboard?.previous ?? [])].sort(byScore);
  const previousById = new Map(previous.map((player) => [player.id, player]));
  const finalById = new Map(finalOrder.map((player, index) => [player.id, index]));
  const initialOrder = [
    ...previous.filter((player) => finalById.has(player.id)),
    ...current
      .filter((player) => !previousById.has(player.id))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ];
  const initialById = new Map(initialOrder.map((player, index) => [player.id, index]));
  const positions = finalOrder.map((player, final) => {
    const initial = initialById.get(player.id) ?? final;
    const oldScore = previousById.get(player.id)?.score ?? 0;
    return {
      player,
      initial,
      final,
      position: initial + (final - initial) * movement,
      score: Math.round(oldScore + (player.score - oldScore) * smooth),
      hasPrevious: previousById.has(player.id),
    };
  });
  const visualOrder = [...positions].sort((a, b) => a.position - b.position || a.final - b.final);
  const visualRanks = new Map(visualOrder.map((entry, index) => [entry.player.id, index + 1]));
  if (!positions.length)
    return (
      <div className="stack">
        {!screen && <p>{t("{count} players", { count: 0 })}</p>}
        <p>{t("No players yet")}</p>
      </div>
    );
  const limit = screen ? positions.length : quiz.phase === "finished" ? 3 : 5;
  const top = visualOrder.slice(0, limit);
  const visible = screen
    ? visualOrder
    : visualOrder.filter((entry) =>
        progress === 1 ? entry.final < limit : entry.initial < limit || entry.final < limit,
      );
  const own = !screen ? positions.find((entry) => entry.player.id === quiz.me?.id) : undefined;
  const ownOutside =
    own && !top.some((entry) => entry.player.id === own.player.id) ? own : undefined;
  return (
    <div className="quiz-leaderboard stack">
      {!screen && <p>{t("{count} players", { count: positions.length })}</p>}
      <div
        className="quiz-animated-leaderboard"
        style={{ height: `${Math.min(limit, positions.length) * 4}rem` }}
      >
        {visible.map(({ player, initial, final, position, score, hasPrevious }) => {
          const change = initial - final;
          const opacity =
            screen || (initial < limit && final < limit)
              ? 1
              : initial < limit
                ? 1 - smooth
                : smooth;
          return (
            <div
              className={`quiz-rank quiz-animated-rank${visualRanks.get(player.id) === 1 ? " quiz-rank-leader" : ""}${player.id === quiz.me?.id ? " quiz-rank-self" : ""}`}
              key={player.id}
              style={{
                transform: `translateY(${(screen ? position : Math.max(0, Math.min(position, limit - 1))) * 4}rem)`,
                opacity,
              }}
              aria-hidden={opacity === 0}
            >
              <strong>{visualRanks.get(player.id)}</strong>
              {visualRanks.get(player.id) === 1 && <Crown size={19} aria-hidden="true" />}
              <Critter id={player.id} />
              <span title={player.name}>{player.name}</span>
              {progress > 0 && hasPrevious && <RankChange change={change} />}
              <b>{score}</b>
            </div>
          );
        })}
      </div>
      {ownOutside && (
        <div className="quiz-rank quiz-rank-self">
          <strong>{visualRanks.get(ownOutside.player.id)}</strong>
          <Critter id={ownOutside.player.id} />
          <span>{t("Your position")}</span>
          {progress > 0 && ownOutside.hasPrevious && (
            <RankChange change={ownOutside.initial - ownOutside.final} />
          )}
          <b>{ownOutside.score}</b>
        </div>
      )}
    </div>
  );
}
function OnlineStatus({ connected }: { connected: boolean }) {
  const { t } = useLanguage();
  return (
    <span className={`quiz-connection ${connected ? "connected" : ""}`}>
      {connected ? t("Live") : t("Reconnecting")}
    </span>
  );
}
function online(players: { seenAt: number }[], now: number) {
  return players.filter((player) => player.seenAt >= now - 25000).length;
}
function phaseText(phase: OrganizerQuiz["phase"], t: ReturnType<typeof useLanguage>["t"]) {
  switch (phase) {
    case "lobby":
      return t("Waiting for the quizmaster");
    case "countdown":
      return t("Get ready!");
    case "question":
      return t("Waiting for answers");
    case "review":
      return t("Review answers");
    case "results":
      return t("Answers");
    case "clip":
      return t("YouTube fragment");
    case "reveal":
      return t("Correct");
    case "slide":
      return t("Title slide");
    case "finished":
      return t("Quiz finished");
  }
}

function OpenAnswerList({
  groups,
  players,
}: {
  groups: { text: string; playerIds: string[]; correct?: boolean }[];
  players: { id: string; name: string }[];
}) {
  const { t } = useLanguage();
  return (
    <div className="quiz-open-answers">
      {groups.length === 0 && <p>{t("No answers submitted")}</p>}
      {groups.map((group) => (
        <div className="quiz-open-group" key={group.text}>
          <div className="quiz-open-people">
            {group.playerIds.map((id) => {
              const player = players.find((entry) => entry.id === id);
              return player ? (
                <div className="quiz-open-person" key={id}>
                  <Critter id={id} />
                  <span>{player.name}</span>
                </div>
              ) : null;
            })}
          </div>
          <div className="quiz-open-bubble">
            {group.text}
            {group.correct !== undefined && (
              <strong> {group.correct ? `✓ ${t("Correct")}` : `✗ ${t("Incorrect")}`}</strong>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function OpenAnswerReview({
  quiz,
  busy,
  onSubmit,
}: {
  quiz: OrganizerQuiz;
  busy: boolean;
  onSubmit: (grades: { text: string; correct: boolean }[]) => void;
}) {
  const { t } = useLanguage();
  const step = quiz.steps[quiz.step];
  const groups = openAnswerGroups(quiz.answers);
  const accepted = step?.type === "question" ? step.answers.map(normalizeOpenAnswer) : [];
  const [overrides, setOverrides] = useState(() => new Map<string, boolean>());
  const graded = groups
    .map((group) => ({
      ...group,
      correct: overrides.get(group.text) ?? accepted.includes(normalizeOpenAnswer(group.text)),
    }))
    .sort((a, b) => Number(a.correct) - Number(b.correct));
  return (
    <div className="stack">
      <h3>{t("Review answers")}</h3>
      {step?.type === "question" && (
        <p>
          {t("Accepted correct answers")}: {step.answers.join(", ")}
        </p>
      )}
      {graded.length === 0 && <p>{t("No answers submitted")}</p>}
      {graded.map((group) => (
        <div className="quiz-review-group" key={group.text}>
          <OpenAnswerList groups={[group]} players={quiz.players} />
          <button
            type="button"
            className="secondary"
            aria-pressed={group.correct}
            onClick={() =>
              setOverrides((current) => new Map(current).set(group.text, !group.correct))
            }
          >
            {group.correct ? t("Mark incorrect") : t("Mark correct")}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={() => onSubmit(graded.map(({ text, correct }) => ({ text, correct })))}
      >
        {t("Submit grades")}
      </button>
    </div>
  );
}

function AnswerResults({ quiz }: { quiz: PublicQuiz }) {
  const { t } = useLanguage();
  const [progress, setProgress] = useState(0);
  const step = quiz.current;
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setProgress(1);
      return;
    }
    let frame: number;
    let start: number | undefined;
    const animate = (time: number) => {
      start ??= time;
      const elapsed = Math.min((time - start) / 1600, 1);
      setProgress(1 - (1 - elapsed) ** 3);
      if (elapsed < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, []);

  if (step?.type !== "question" || !step.answers) return null;
  const counts = step.answers.map((_, i) => quiz.distribution?.[i] ?? 0);
  const maxCount = Math.max(1, ...counts);
  return (
    <div className="quiz-results stack">
      <div className="quiz-results-heading">
        <p className="quiz-results-eyebrow">{t("Answer results")}</p>
        <h1>{step.question}</h1>
      </div>
      <div className="quiz-result-list">
        {step.answers.map((answer, i) => {
          const correct = quiz.phase === "reveal" && step.correct === i;
          return (
            <div className={`quiz-result ${correct ? "quiz-result-correct" : ""}`} key={i}>
              <div className="quiz-result-label">
                <b className={`quiz-result-letter quiz-option-${i}`}>{"ABCD"[i]}</b>
                <span>{answer}</span>
                {correct && <strong className="quiz-result-badge">✦ {t("Correct answer")}</strong>}
                <strong aria-hidden="true">{Math.floor(counts[i] * progress)}</strong>
                <span className="sr-only">
                  {t("Answers")}: {counts[i]}
                </span>
              </div>
              <div className="quiz-result-track" aria-hidden="true">
                <div
                  className={`quiz-result-fill quiz-option-${i}`}
                  style={{ width: `${(counts[i] / maxCount) * progress * 100}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      {quiz.phase === "results" && <p>{t("Waiting for the quizmaster")}</p>}
    </div>
  );
}

function AnswerDelayControl({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const { t } = useLanguage();
  const [seconds, setSeconds] = useState(Math.max(1, value ?? defaultAnswerDelay));
  const mode = value === null ? "manual" : value === 0 ? "instant" : "timed";
  const modes = [
    ["instant", t("Instant"), 0],
    ["timed", t("After a delay"), seconds],
    ["manual", t("Quizmaster"), null],
  ] as const;
  return (
    <section className="panel stack quiz-answer-delay">
      <h2>{t("Show answers")}</h2>
      <div className="quiz-segmented" role="radiogroup" aria-label={t("Show answers")}>
        {modes.map(([key, label, next]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={mode === key}
            className={mode === key ? "active" : ""}
            onClick={() => onChange(next)}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "timed" && (
        <label className="stack">
          <span>
            {t("Answers appear after")} <b>{seconds}s</b>
          </span>
          <input
            type="range"
            min={1}
            max={maxAnswerDelay}
            step={1}
            value={seconds}
            onChange={(event) => setSeconds(Number(event.target.value))}
            onPointerUp={() => onChange(seconds)}
            onKeyUp={() => onChange(seconds)}
            onBlur={() => onChange(seconds)}
          />
        </label>
      )}
      {mode === "instant" && <small>{t("Answers appear together with the question.")}</small>}
      {mode === "manual" && <small>{t("Answers appear when you press “Show answers”.")}</small>}
      <small>{t("Applies from the next question.")}</small>
    </section>
  );
}

export function QuizHost({ id }: { id: string }) {
  const { t, errorMessage } = useLanguage();
  const [token] = useState(() => window.location.hash.slice(1));
  const { quiz, error, connected, refresh } = useQuizLive(id, "host", token);
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetError, setResetError] = useState("");
  const now = useServerTime(quiz?.serverNow ?? Date.now());
  async function advance(step: number, phase: OrganizerQuiz["phase"]) {
    setBusy(true);
    setActionError("");
    try {
      await api.advanceQuiz(id, token, step, phase, quiz?.round ?? 0);
      await refresh();
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  async function showAnswers() {
    setBusy(true);
    setActionError("");
    try {
      await api.showQuizAnswers(id, token);
      await refresh();
    } catch (failure) {
      setActionError(errorMessage(failure));
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  async function grade(grades: { text: string; correct: boolean }[]) {
    if (!quiz) return;
    setBusy(true);
    setActionError("");
    try {
      await api.gradeQuiz(id, token, quiz.step, quiz.round ?? 0, grades);
      await refresh();
    } catch (failure) {
      setActionError(errorMessage(failure));
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  async function setAnswerDelay(answerDelay: number | null) {
    setActionError("");
    try {
      await api.setQuizAnswerDelay(id, token, answerDelay);
      await refresh();
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }
  async function reset(version: number) {
    setBusy(true);
    setActionError("");
    setResetError("");
    try {
      await api.resetQuiz(id, token, version);
      await refresh();
      setResetOpen(false);
    } catch (failure) {
      setResetError(errorMessage(failure));
      await refresh();
    } finally {
      setBusy(false);
    }
  }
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
  const current = quiz.steps[quiz.step];
  const upcoming = quiz.steps.slice(quiz.step + 1);
  const visibleUpcoming = expandedSteps ? upcoming : upcoming.slice(0, 5);
  const start = answersStart(quiz);
  const answersShown = start !== null && now >= start;
  const deadline =
    quiz.phase === "countdown"
      ? quiz.startsAt
      : start === null || !answersShown
        ? start
        : start + (current?.type === "question" ? current.seconds * 1000 : 0);
  const remaining =
    current?.type === "question" && deadline !== null
      ? Math.max(0, Math.ceil((deadline - now) / 1000))
      : 0;
  const joinUrl = `${location.origin}/q/${id}`;
  return (
    <div className="container quiz-host stack">
      <div className="quiz-host-heading">
        <div>
          <p className="quiz-eyebrow">{t("Quizmaster")}</p>
          <h1>{quiz.title}</h1>
        </div>
        <OnlineStatus connected={connected} />
      </div>
      <p>{t("Keep your quizmaster link safe. Anyone with it can control the quiz.")}</p>
      <div className="quiz-share panel">
        <div>
          <small>{t("Player link")}</small>
          <a href={joinUrl}>{joinUrl}</a>
        </div>
        <CopyLink path={`/q/${id}`} label={t("Copy link")} />
        {quiz.phase === "lobby" && (
          <a className="secondary" href={`/q/${id}/edit#${token}`}>
            {t("Edit quiz")}
          </a>
        )}
        <a className="secondary" href={`/q/${id}/screen`} target="_blank" rel="noopener noreferrer">
          {t("Open big screen")}
        </a>
        <CopyLink path={`/q/${id}/screen`} label={t("Copy big screen link")} />
      </div>
      {(error || actionError) && (
        <p className="error" role="alert">
          {actionError || errorMessage(new Error(error))}
        </p>
      )}
      <div className="quiz-host-grid">
        <section className="panel stack">
          <div className="quiz-step-head">
            <h2>
              {quiz.phase === "slide" && current?.type === "scoreboard"
                ? t("Scoreboard")
                : phaseText(quiz.phase, t)}
            </h2>
            <strong>
              {online(quiz.players, now)} {t("players online")}
            </strong>
          </div>
          {current?.type === "question" && (
            <>
              <h3>{current.question}</h3>
              {(quiz.phase === "question" || quiz.phase === "countdown") && (
                <strong>
                  {quiz.phase === "question" && start === null
                    ? t("Answers are hidden")
                    : `${remaining}s`}
                </strong>
              )}
              {(quiz.phase === "question" || quiz.phase === "countdown") && start === null && (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => void showAnswers()}
                >
                  {t("Show answers")}
                </button>
              )}
              {current.questionType === "open" && quiz.phase === "review" ? (
                <OpenAnswerReview
                  key={`${quiz.round ?? 0}:${quiz.step}`}
                  quiz={quiz}
                  busy={busy}
                  onSubmit={(grades) => void grade(grades)}
                />
              ) : (
                <div className="quiz-host-answers">
                  {current.answers.map((answer, i) => (
                    <div key={i}>
                      {current.questionType !== "open" && <b>{"ABCD"[i]}</b>} {answer}{" "}
                      {(quiz.phase === "results" || quiz.phase === "reveal") &&
                        current.questionType !== "open" &&
                        `(${quiz.answers.filter((entry) => entry.choice === i).length})`}{" "}
                      {current.questionType !== "open" &&
                      quiz.phase === "reveal" &&
                      i === current.correct
                        ? "✓"
                        : ""}
                    </div>
                  ))}
                </div>
              )}
              <p>
                {quiz.answers.length} / {quiz.eligible.length} {t("answered")}
              </p>
            </>
          )}
          {current?.type === "title" && <h3>{current.title}</h3>}
          {(quiz.phase === "lobby" ||
            quiz.phase === "results" ||
            quiz.phase === "clip" ||
            quiz.phase === "reveal" ||
            quiz.phase === "slide") && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void advance(quiz.step, quiz.phase)}
            >
              {quiz.phase === "lobby"
                ? t("Start quiz")
                : quiz.phase === "results"
                  ? current?.type === "question" && current.clip
                    ? t("Show fragment")
                    : t("Show correct answer")
                  : quiz.phase === "clip"
                    ? t("Show correct answer")
                    : t("Next step")}
            </button>
          )}
          <Dialog.Root
            open={resetOpen}
            onOpenChange={(open) => {
              if (!open) setResetError("");
              setResetOpen(open);
            }}
          >
            <Dialog.Trigger asChild>
              <button className="secondary" type="button" disabled={busy}>
                {t("Reset quiz")}
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="dialog-overlay" />
              <Dialog.Content
                className="dialog stack"
                onEscapeKeyDown={(event) => {
                  if (busy) event.preventDefault();
                }}
                onInteractOutside={(event) => {
                  if (busy) event.preventDefault();
                }}
              >
                <Dialog.Title asChild>
                  <h2>{t("Reset quiz?")}</h2>
                </Dialog.Title>
                <Dialog.Description>
                  {t(
                    "This clears scores, answers and progress. Players, quiz content and links stay the same.",
                  )}
                </Dialog.Description>
                {resetError && (
                  <p className="error" role="alert">
                    {resetError}
                  </p>
                )}
                <div className="dialog-actions">
                  <Dialog.Close asChild>
                    <button className="secondary" type="button" disabled={busy}>
                      {t("Cancel")}
                    </button>
                  </Dialog.Close>
                  <button
                    className="primary"
                    type="button"
                    disabled={busy}
                    onClick={() => void reset(quiz.version)}
                  >
                    {t("Reset quiz")}
                  </button>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </section>
        <AnswerDelayControl
          value={quizAnswerDelay(quiz)}
          onChange={(value) => void setAnswerDelay(value)}
        />
        <section className="panel stack">
          <h2>{t("Scoreboard")}</h2>
          <Leaderboard players={quiz.players} compact />
        </section>
        <section className="panel stack quiz-upcoming">
          <h2>{t("Next up")}</h2>
          {upcoming.length ? (
            <ol>
              {visibleUpcoming.map((step, index) => (
                <li key={index}>
                  <b>
                    {step.type === "question"
                      ? t("Question")
                      : step.type === "title"
                        ? t("Title slide")
                        : t("Scoreboard")}
                  </b>
                  <span>
                    {step.type === "question"
                      ? step.question
                      : step.type === "title"
                        ? step.title
                        : ""}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p>{t("No more steps")}</p>
          )}
          {upcoming.length > 5 && (
            <button
              className="secondary"
              type="button"
              onClick={() => setExpandedSteps(!expandedSteps)}
            >
              {expandedSteps ? t("Show less") : t("Show all")}
            </button>
          )}
        </section>
      </div>
    </div>
  );
}

function QuizDisplay({ quiz, screen = false }: { quiz: PublicQuiz; screen?: boolean }) {
  const { t } = useLanguage();
  const now = useServerTime(quiz.serverNow);
  const step = quiz.current;
  const seconds =
    quiz.startsAt && step?.type === "question"
      ? Math.max(
          0,
          Math.ceil(
            ((quiz.phase === "countdown"
              ? quiz.startsAt
              : (quiz.answersAt ?? quiz.startsAt) + step.seconds * 1000) -
              now) /
              1000,
          ),
        )
      : 0;
  if (quiz.phase === "lobby") {
    const players = quiz.players.filter((player) => player.seenAt >= now - 25000);
    const critterSize = Math.max(5, Math.min(12, 24 / Math.sqrt(Math.max(players.length, 1))));
    return (
      <div className="quiz-lobby stack">
        <h1>{quiz.title}</h1>
        <h2>{t("Join at")}</h2>
        <strong className="quiz-url">
          {location.host}/q/{quiz.id}
        </strong>
        <p>
          {players.length} {t("players online")}
        </p>
        <div className="quiz-critters">
          {players.map((player) => (
            <div className="quiz-critter" key={player.id} style={{ width: `${critterSize}rem` }}>
              <Critter id={player.id} />
              <span>{player.name}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (quiz.phase === "countdown")
    return (
      <div className="quiz-center">
        <h2>{t("Get ready!")}</h2>
        <div className="quiz-countdown">{seconds}</div>
      </div>
    );
  if (quiz.phase === "finished" || step?.type === "scoreboard")
    return (
      <div className="quiz-center stack">
        {(!screen || quiz.phase !== "finished") && (
          <h1>{quiz.phase === "finished" ? t("Quiz finished") : t("Scoreboard")}</h1>
        )}
        {screen && quiz.phase === "finished" ? (
          <FinalPodium quiz={quiz} />
        ) : (
          <AnimatedLeaderboard
            key={`${quiz.id}:${quiz.round}:${quiz.step}:${quiz.phase}`}
            quiz={quiz}
            screen={screen}
          />
        )}
      </div>
    );
  if (step?.type === "title")
    return (
      <div className="quiz-center">
        <h1>{step.title}</h1>
      </div>
    );
  if (step?.type !== "question")
    return <div className="quiz-center">{t("Waiting for the quizmaster")}</div>;
  if (quiz.phase === "clip")
    return screen && step.clip ? (
      <YouTubeClip clip={step.clip} autoplay />
    ) : (
      <div className="quiz-center">{t("Look at the big screen")}</div>
    );
  if (
    step.questionType === "open" &&
    (quiz.phase === "review" || quiz.phase === "results" || quiz.phase === "reveal")
  )
    return (
      <div className="quiz-question stack">
        <h1>{step.question}</h1>
        <OpenAnswerList groups={quiz.openAnswers ?? []} players={quiz.players} />
        {quiz.phase === "reveal" && step.answers && (
          <p>
            {t("Accepted correct answers")}: {step.answers.join(", ")}
          </p>
        )}
        {quiz.phase === "review" && <p>{t("Waiting for the quizmaster")}</p>}
      </div>
    );
  if (quiz.phase === "results" || quiz.phase === "reveal")
    return <AnswerResults key={`${quiz.id}-${quiz.step}`} quiz={quiz} />;
  return (
    <div className="quiz-question stack">
      <div className="quiz-step-head">
        <h1>{step.question}</h1>
        {quiz.phase === "question" && (step.answers || step.answerAvailable) && (
          <span className="quiz-timer">{seconds}</span>
        )}
      </div>
      {quiz.phase === "question" && (step.answers || step.answerAvailable) && (
        <p>
          {quiz.answered} / {quiz.eligible} {t("answered")}
        </p>
      )}
      {step.questionType === "open" && step.answerAvailable ? (
        <p>{t("Type your answer on your device")}</p>
      ) : step.answers ? (
        <div className="quiz-options">
          {step.answers.map((answer, i) => (
            <div className={`quiz-option quiz-option-${i}`} key={i}>
              <b>{"ABCD"[i]}</b>
              <span>{answer}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="quiz-center">{t("Answers coming up…")}</p>
      )}
    </div>
  );
}

export function QuizScreen({ id }: { id: string }) {
  const { t, errorMessage } = useLanguage();
  const { quiz, error, connected } = useQuizLive(id, "screen", "");
  return (
    <div
      className={`quiz-big-screen${quiz?.phase === "finished" ? " quiz-big-screen-finished" : ""}`}
    >
      {!quiz ? (
        <div role="status">{error ? errorMessage(new Error(error)) : t("Loading…")}</div>
      ) : (
        <>
          <div className="quiz-screen-top">
            <OnlineStatus connected={connected} />
            {quiz.phase !== "lobby" && (
              <strong>
                {t("Join at")}: {location.host}/q/{id}
              </strong>
            )}
          </div>
          {error && (
            <p className="error" role="alert">
              {errorMessage(new Error(error))}
            </p>
          )}
          <QuizDisplay quiz={quiz} screen />
        </>
      )}
    </div>
  );
}

export function QuizPlayer({ id }: { id: string }) {
  const { t, errorMessage } = useLanguage();
  const [session] = useState(() => {
    try {
      return { token: localStorage.getItem(`bingoflamingo.quiz.${id}`) ?? "", error: "" };
    } catch {
      return { token: "", error: t("Your browser could not load your player session.") };
    }
  });
  const [token, setToken] = useState(session.token);
  const { quiz, error, connected, refresh } = useQuizLive(id, "player", token);
  const [name, setName] = useState("");
  const [openAnswer, setOpenAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(session.error);
  useEffect(() => setOpenAnswer(""), [quiz?.step, quiz?.round]);
  async function join(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setActionError("");
    try {
      const result = await api.joinQuiz(id, name);
      try {
        localStorage.setItem(`bingoflamingo.quiz.${id}`, result.token);
      } catch {
        setActionError(t("Your browser could not save your player session. Keep this page open."));
      }
      setToken(result.token);
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  async function answer(choice: number | string, step: number) {
    setBusy(true);
    setActionError("");
    try {
      await api.answerQuiz(id, token, choice, step, quiz?.round ?? 0);
      setOpenAnswer("");
      await refresh();
    } catch (failure) {
      setActionError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }
  if (!quiz)
    return (
      <div className="container panel" role="status">
        {error ? errorMessage(new Error(error)) : t("Loading…")}
      </div>
    );
  const step = quiz.current;
  return (
    <div className="container quiz-player stack">
      <div className="quiz-step-head">
        <h1>{quiz.title}</h1>
        <OnlineStatus connected={connected} />
      </div>
      {(error || actionError) && (
        <p className="error" role="alert">
          {actionError || errorMessage(new Error(error))}
        </p>
      )}
      {!quiz.me ? (
        <form className="panel stack" onSubmit={join}>
          <h2>{t("Join the quiz")}</h2>
          <label>
            {t("Your name")}
            <input
              autoComplete="nickname"
              required
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button className="primary" type="submit" disabled={busy}>
            {t("Join")}
          </button>
        </form>
      ) : quiz.phase === "question" && step?.type === "question" ? (
        <div className="stack">
          <h2>{step.question}</h2>
          {quiz.me.answered ? (
            <div className="panel quiz-center">
              <h2>{t("Answer locked in!")}</h2>
              <p>{t("Look at the big screen")}</p>
            </div>
          ) : !quiz.me.eligible ? (
            <p>{t("You joined after this question began. Get ready for the next one!")}</p>
          ) : step.questionType === "open" && step.answerAvailable ? (
            <form
              className="panel stack"
              onSubmit={(event) => {
                event.preventDefault();
                void answer(openAnswer, quiz.step);
              }}
            >
              <label>
                {t("Your answer")}
                <input
                  required
                  maxLength={200}
                  value={openAnswer}
                  onChange={(event) => setOpenAnswer(event.target.value)}
                />
              </label>
              <button className="primary" type="submit" disabled={busy || !openAnswer.trim()}>
                {t("Submit answer")}
              </button>
            </form>
          ) : !step.answers ? (
            <p className="quiz-center">{t("Answers coming up…")}</p>
          ) : (
            <div className="quiz-options">
              {step.answers.map((answerText, i) => (
                <button
                  type="button"
                  className={`quiz-option quiz-option-${i}`}
                  disabled={busy}
                  key={i}
                  onClick={() => void answer(i, quiz.step)}
                >
                  <b>{"ABCD"[i]}</b>
                  <span>{answerText}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : quiz.phase === "countdown" ? (
        <QuizDisplay quiz={quiz} />
      ) : quiz.phase === "review" ||
        quiz.phase === "results" ||
        quiz.phase === "clip" ||
        quiz.phase === "reveal" ? (
        <QuizDisplay quiz={quiz} />
      ) : quiz.phase === "finished" || step?.type === "scoreboard" || step?.type === "title" ? (
        <QuizDisplay quiz={quiz} />
      ) : (
        <div className="panel quiz-center stack">
          <Critter id={quiz.me.id} />
          <h2>{t("You are in!")}</h2>
          <p>{t("Look at the big screen")}</p>
        </div>
      )}
    </div>
  );
}
