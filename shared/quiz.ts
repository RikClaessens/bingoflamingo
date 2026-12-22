import { z } from "zod";

const text = z.string().trim().min(1).max(200);
export function youtubeVideoId(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase();
    let id: string | null = null;
    if (host === "youtu.be") id = url.pathname.slice(1);
    else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v");
      else id = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)\/?$/)?.[1] ?? null;
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
export const youtubeClipSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2048)
    .refine((value) => youtubeVideoId(value) !== null, {
      message: "Enter a valid YouTube video URL.",
    }),
  start: z.number().int().min(0).max(10000000),
  duration: z.number().int().min(1).max(86400),
});
export const quizStepSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("title"), title: text }),
  z.object({ type: z.literal("scoreboard") }),
  z
    .object({
      type: z.literal("question"),
      question: text,
      answers: z.array(text).min(2).max(4),
      correct: z.number().int().min(0).max(3),
      seconds: z.number().int().min(5).max(300),
      clip: youtubeClipSchema.optional(),
    })
    .refine((question) => question.correct < question.answers.length, {
      path: ["correct"],
      message: "Choose a filled-in answer as the correct answer.",
    }),
]);
export const createQuizSchema = z.object({
  title: text,
  mode: z.enum(["timed", "correct"]),
  steps: z.array(quizStepSchema).min(1).max(50),
});
export type QuizStep = z.infer<typeof quizStepSchema>;
export type QuizInput = z.infer<typeof createQuizSchema>;
export type QuizPlayer = {
  id: string;
  name: string;
  tokenHash: string;
  seenAt: number;
  score: number;
};
export type QuizAnswer = { playerId: string; choice: number; score: number };
export type ScoreboardEntry = { id: string; name: string; score: number };
export type QuizScoreboard = {
  previous: ScoreboardEntry[];
  current: ScoreboardEntry[];
  startedAt: number;
};
export const defaultAnswerDelay = 3;
export const maxAnswerDelay = 10;
// Seconds between the question appearing and its answers appearing; null means the quizmaster decides.
export const answerDelaySchema = z.number().int().min(0).max(maxAnswerDelay).nullable();
export const quizSettingsSchema = z.object({ answerDelay: answerDelaySchema });
export type Quiz = QuizInput & {
  id: string;
  version: number;
  phase: "lobby" | "countdown" | "question" | "results" | "clip" | "reveal" | "slide" | "finished";
  step: number;
  startsAt: number | null;
  answerDelay?: number | null;
  answersAt?: number | null;
  players: QuizPlayer[];
  eligible: string[];
  answers: QuizAnswer[];
  round?: number;
  scoreboard?: QuizScoreboard;
};
export type PublicQuiz = {
  id: string;
  title: string;
  mode: QuizInput["mode"];
  phase: Quiz["phase"];
  version: number;
  step: number;
  current?:
    | { type: "title"; title: string }
    | { type: "scoreboard" }
    | {
        type: "question";
        question: string;
        answers?: string[];
        seconds: number;
        correct?: number;
        clip?: z.infer<typeof youtubeClipSchema>;
      };
  startsAt: number | null;
  answersAt?: number | null;
  answerDelay?: number | null;
  players: { id: string; name: string; seenAt: number; score?: number }[];
  answered: number;
  eligible: number;
  distribution?: number[];
  me?: { id: string; answered: boolean; eligible: boolean };
  serverNow: number;
  round: number;
  scoreboard?: QuizScoreboard;
};
export type OrganizerQuiz = Omit<Quiz, "players"> & {
  players: Omit<QuizPlayer, "tokenHash">[];
  serverNow: number;
};

export const quizAnswerDelay = (quiz: { answerDelay?: number | null }) =>
  quiz.answerDelay === undefined ? defaultAnswerDelay : quiz.answerDelay;

// Moment the answers appear and the timer starts; null while the quizmaster has not shown them.
export const answersStart = (quiz: { startsAt: number | null; answersAt?: number | null }) =>
  quiz.answersAt === undefined ? quiz.startsAt : quiz.answersAt;

export function showQuizAnswers(quiz: Quiz, now: number): Quiz {
  if (
    (quiz.phase !== "countdown" && quiz.phase !== "question") ||
    quiz.startsAt === null ||
    answersStart(quiz) !== null
  )
    throw new Error("The answers cannot be shown now.");
  return { ...quiz, answersAt: Math.max(now, quiz.startsAt) };
}

export function newQuiz(id: string, input: QuizInput): Quiz {
  return {
    ...input,
    id,
    version: 0,
    phase: "lobby",
    step: -1,
    startsAt: null,
    players: [],
    eligible: [],
    answers: [],
    round: 0,
  };
}

function scoreboardEntries(players: QuizPlayer[]): ScoreboardEntry[] {
  return players.map(({ id, name, score }) => ({ id, name, score }));
}

export function resetQuiz(quiz: Quiz): Quiz {
  const { scoreboard: _scoreboard, ...rest } = quiz;
  return {
    ...rest,
    phase: "lobby",
    step: -1,
    startsAt: null,
    players: quiz.players.map((player) => ({ ...player, score: 0 })),
    eligible: [],
    answers: [],
    round: (quiz.round ?? 0) + 1,
  };
}

export function advanceQuiz(quiz: Quiz, now: number): Quiz {
  if (quiz.phase === "results") {
    const step = quiz.steps[quiz.step];
    return { ...quiz, phase: step?.type === "question" && step.clip ? "clip" : "reveal" };
  }
  if (quiz.phase === "clip") return { ...quiz, phase: "reveal" };
  if (quiz.phase === "countdown" || quiz.phase === "question")
    throw new Error("Wait for the question to finish.");
  if (quiz.phase === "finished") throw new Error("The quiz has finished.");
  const current =
    !quiz.scoreboard && quiz.steps[quiz.step]?.type === "scoreboard"
      ? {
          ...quiz,
          scoreboard: { previous: [], current: scoreboardEntries(quiz.players), startedAt: now },
        }
      : quiz;
  const index = current.step + 1;
  const step = current.steps[index];
  if (!step || step.type === "scoreboard") {
    return {
      ...current,
      step: index,
      phase: step ? "slide" : "finished",
      startsAt: null,
      scoreboard: {
        previous: current.scoreboard?.current ?? [],
        current: scoreboardEntries(current.players),
        startedAt: now,
      },
    };
  }
  if (step.type !== "question") return { ...current, step: index, phase: "slide", startsAt: null };
  const answerDelay = quizAnswerDelay(current);
  return {
    ...current,
    step: index,
    phase: "countdown",
    startsAt: now + 3000,
    answersAt: answerDelay === null ? null : now + 3000 + answerDelay * 1000,
    eligible: current.players.filter((player) => player.seenAt >= now - 25000).map((p) => p.id),
    answers: [],
  };
}

export function updateQuizClock(quiz: Quiz, now: number): Quiz {
  const step = quiz.steps[quiz.step];
  const start = answersStart(quiz);
  if (!step || step.type !== "question" || quiz.startsAt === null) return quiz;
  if (
    (quiz.phase === "countdown" || quiz.phase === "question") &&
    start !== null &&
    now >= start + step.seconds * 1000
  )
    return { ...quiz, phase: "results" };
  if (quiz.phase !== "countdown" && quiz.phase !== "question") return quiz;
  const eligible = quiz.eligible.filter(
    (id) =>
      quiz.answers.some((answer) => answer.playerId === id) ||
      quiz.players.some((player) => player.id === id && player.seenAt >= now - 25000),
  );
  const phase =
    quiz.phase === "countdown" && now < quiz.startsAt
      ? "countdown"
      : eligible.length > 0 &&
          eligible.every((id) => quiz.answers.some((answer) => answer.playerId === id))
        ? "results"
        : "question";
  return phase !== quiz.phase || eligible.length !== quiz.eligible.length
    ? { ...quiz, phase, eligible }
    : quiz;
}

export function answerQuiz(quiz: Quiz, playerId: string, choice: number, now: number): Quiz {
  const current = updateQuizClock(quiz, now);
  const step = current.steps[current.step];
  const start = answersStart(current);
  if (current.phase !== "question" || step?.type !== "question" || start === null || now < start)
    throw new Error("This question is not accepting answers.");
  if (!Number.isInteger(choice) || choice < 0 || choice >= step.answers.length)
    throw new Error("Invalid answer.");
  if (!current.eligible.includes(playerId))
    throw new Error("You joined after this question began.");
  if (current.answers.some((answer) => answer.playerId === playerId))
    throw new Error("You have already answered.");
  const score =
    choice === step.correct
      ? current.mode === "correct"
        ? 1
        : Math.min(1000, Math.max(0, Math.ceil(1000 * (1 - (now - start) / (step.seconds * 1000)))))
      : 0;
  const answers = [...current.answers, { playerId, choice, score }];
  return {
    ...current,
    answers,
    players: current.players.map((player) =>
      player.id === playerId ? { ...player, score: player.score + score } : player,
    ),
    phase:
      current.eligible.length > 0 && answers.length === current.eligible.length
        ? "results"
        : "question",
  };
}
