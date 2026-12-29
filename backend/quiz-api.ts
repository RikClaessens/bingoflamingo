import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import {
  advanceQuiz,
  answerQuiz,
  answersStart,
  createQuizSchema,
  gradeOpenAnswers,
  newQuiz,
  openAnswerGroups,
  quizAnswerDelay,
  quizSettingsSchema,
  resetQuiz,
  showQuizAnswers,
  updateQuizClock,
  type Quiz,
} from "../shared/quiz.ts";

export type StoredQuiz = {
  pk: string;
  sk: string;
  tokenHash: string;
  expiresAt: number;
  game: Quiz;
};
export type QuizStore = {
  get: (pk: string) => Promise<StoredQuiz | undefined>;
  put: (item: StoredQuiz) => Promise<void>;
  update: (pk: string, version: number, game: Quiz, expiresAt: number) => Promise<void>;
  notify: (id: string) => Promise<void>;
};
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const expires = () => Math.floor(Date.now() / 1000) + 365 * 24 * 60 * 60;
const response = (statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body),
});
const matches = (value: string | undefined, expected: string) =>
  !!value &&
  value.length < 200 &&
  timingSafeEqual(Buffer.from(hash(value), "hex"), Buffer.from(expected, "hex"));

function publicQuiz(quiz: Quiz, playerToken?: string) {
  const step = quiz.steps[quiz.step];
  const player = quiz.players.find((p) => matches(playerToken, p.tokenHash));
  const start = answersStart(quiz);
  const answersVisible =
    (quiz.phase !== "countdown" && quiz.phase !== "question") ||
    (start !== null && Date.now() >= start);
  const visibleStep =
    step?.type === "question"
      ? {
          type: step.type,
          ...(step.questionType ? { questionType: step.questionType } : {}),
          question: step.question,
          ...(step.questionType === "open"
            ? {
                answerAvailable: answersVisible,
                ...(quiz.phase === "reveal" ? { answers: step.answers } : {}),
              }
            : answersVisible
              ? { answers: step.answers }
              : {}),
          seconds: step.seconds,
          ...(quiz.phase === "clip" && step.clip ? { clip: step.clip } : {}),
          ...(quiz.phase === "reveal" && step.questionType !== "open"
            ? { correct: step.correct }
            : {}),
        }
      : step;
  return {
    id: quiz.id,
    title: quiz.title,
    mode: quiz.mode,
    phase: quiz.phase,
    version: quiz.version,
    step: quiz.step,
    current: visibleStep,
    startsAt: quiz.startsAt,
    answersAt: start,
    answerDelay: quizAnswerDelay(quiz),
    round: quiz.round ?? 0,
    ...(quiz.phase === "finished" || step?.type === "scoreboard"
      ? { scoreboard: quiz.scoreboard }
      : {}),
    players: quiz.players.map(({ id, name, seenAt, score }) => ({
      id,
      name,
      seenAt,
      ...(quiz.phase === "reveal" || step?.type === "scoreboard" || quiz.phase === "finished"
        ? { score }
        : {}),
    })),
    answered: quiz.answers.length,
    eligible: quiz.eligible.length,
    distribution:
      (quiz.phase === "results" || quiz.phase === "reveal") &&
      step?.type === "question" &&
      step.questionType !== "open"
        ? step.answers.map((_, choice) => quiz.answers.filter((a) => a.choice === choice).length)
        : undefined,
    openAnswers:
      step?.type === "question" &&
      step.questionType === "open" &&
      (quiz.phase === "review" || quiz.phase === "results" || quiz.phase === "reveal")
        ? openAnswerGroups(quiz.answers).map(({ text, playerIds, correct }) => ({
            text,
            playerIds,
            ...(quiz.phase === "reveal" ? { correct } : {}),
          }))
        : undefined,
    me: player
      ? {
          id: player.id,
          answered: quiz.answers.some((answer) => answer.playerId === player.id),
          eligible: quiz.eligible.includes(player.id),
        }
      : undefined,
    serverNow: Date.now(),
  };
}

export async function quizApi(
  event: APIGatewayProxyEventV2,
  body: unknown,
  store: QuizStore,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  const path = event.rawPath.replace(/^\/api/, "");
  if (method === "POST" && path === "/quizzes") {
    const input = createQuizSchema.parse(body);
    const id = randomBytes(6).toString("base64url");
    const secret = token();
    const quiz = newQuiz(id, input);
    await store.put({
      pk: `QUIZ#${id}`,
      sk: "META",
      tokenHash: hash(secret),
      expiresAt: expires(),
      game: quiz,
    });
    return response(201, { id, token: secret });
  }
  const match = path.match(
    /^\/quizzes\/([A-Za-z0-9_-]{8})(?:\/(join|heartbeat|answer|advance|grade|setup|settings|show-answers|reset))?$/,
  );
  if (!match) return response(404, { error: "Not found." });
  const id = match[1];
  const pk = `QUIZ#${id}`;
  const now = Date.now();
  for (let attempt = 0; attempt < 30; attempt++) {
    const item = await store.get(pk);
    if (!item || item.expiresAt <= Date.now() / 1000)
      return response(404, { error: "Quiz not found or expired." });
    const organizer = matches(event.headers["x-organizer-token"], item.tokenHash);
    if (event.headers["x-organizer-token"] && !organizer)
      return response(403, { error: "Organizer link required." });
    let quiz = updateQuizClock(item.game, now);
    let result: unknown;
    let notify = true;
    if (method === "GET" && !match[2]) {
      result = undefined;
    } else if (method === "POST" && match[2] === "join") {
      const { name } = z.object({ name: z.string().trim().min(1).max(40) }).parse(body);
      if (quiz.players.length >= 100) return response(400, { error: "This quiz is full." });
      if (quiz.phase === "finished") return response(400, { error: "This quiz has finished." });
      const playerToken = token();
      const player = {
        id: randomBytes(9).toString("base64url"),
        name,
        tokenHash: hash(playerToken),
        score: 0,
        seenAt: now,
      };
      quiz = {
        ...quiz,
        players: [...quiz.players, player],
        eligible:
          quiz.phase === "countdown" || quiz.phase === "question"
            ? [...quiz.eligible, player.id]
            : quiz.eligible,
        ...(quiz.scoreboard && quiz.steps[quiz.step]?.type === "scoreboard"
          ? {
              scoreboard: {
                ...quiz.scoreboard,
                current: [
                  ...quiz.scoreboard.current,
                  { id: player.id, name: player.name, score: 0 },
                ],
              },
            }
          : {}),
      };
      result = { token: playerToken, id: player.id };
    } else if (method === "POST" && match[2] === "heartbeat") {
      const player = quiz.players.find((p) =>
        matches(event.headers["x-player-token"], p.tokenHash),
      );
      if (!player) return response(403, { error: "Player link required." });
      notify = player.seenAt < now - 25000 || quiz.phase !== item.game.phase;
      quiz = {
        ...quiz,
        players: quiz.players.map((p) => (p.id === player.id ? { ...p, seenAt: now } : p)),
        eligible:
          (quiz.phase === "countdown" || quiz.phase === "question") &&
          !quiz.eligible.includes(player.id)
            ? [...quiz.eligible, player.id]
            : quiz.eligible,
      };
      result = { ok: true };
    } else if (method === "POST" && match[2] === "answer") {
      const player = quiz.players.find((p) =>
        matches(event.headers["x-player-token"], p.tokenHash),
      );
      if (!player) return response(403, { error: "Player link required." });
      const { choice, step, round } = z
        .object({
          choice: z.union([z.number().int().min(0).max(3), z.string().min(1).max(200)]),
          step: z.number().int().min(0),
          round: z.number().int().min(0).default(0),
        })
        .parse(body);
      if (step !== quiz.step || round !== (quiz.round ?? 0))
        return response(409, { error: "This question has changed." });
      try {
        quiz = answerQuiz(quiz, player.id, choice, now);
      } catch (error) {
        return response(400, { error: error instanceof Error ? error.message : "Cannot answer." });
      }
      result = { ok: true };
    } else if (method === "POST" && match[2] === "grade") {
      if (!organizer) return response(403, { error: "Organizer link required." });
      const { step, round, grades } = z
        .object({
          step: z.number().int().min(0),
          round: z.number().int().min(0),
          grades: z
            .array(z.object({ text: z.string().min(1).max(200), correct: z.boolean() }))
            .max(100),
        })
        .parse(body);
      if (step !== quiz.step || round !== (quiz.round ?? 0) || quiz.phase !== "review")
        return response(409, { error: "The quiz has changed. Please try again." });
      try {
        quiz = gradeOpenAnswers(quiz, grades);
      } catch (error) {
        return response(400, {
          error: error instanceof Error ? error.message : "Cannot grade answers.",
        });
      }
      result = { ok: true };
    } else if (method === "PUT" && match[2] === "setup") {
      if (!organizer) return response(403, { error: "Organizer link required." });
      if (quiz.phase !== "lobby") return response(400, { error: "The quiz has already started." });
      quiz = { ...quiz, ...createQuizSchema.parse(body) };
      result = { ok: true };
    } else if (method === "POST" && match[2] === "advance") {
      if (!organizer) return response(403, { error: "Organizer link required." });
      const { step, phase, round } = z
        .object({
          step: z.number().int().min(-1),
          phase: z.enum([
            "lobby",
            "countdown",
            "question",
            "review",
            "results",
            "clip",
            "reveal",
            "slide",
            "finished",
          ]),
          round: z.number().int().min(0).default(0),
        })
        .parse(body);
      if (step !== quiz.step || phase !== quiz.phase || round !== (quiz.round ?? 0))
        return response(409, { error: "The quiz has changed. Please try again." });
      try {
        quiz = advanceQuiz(quiz, now);
      } catch (error) {
        return response(400, { error: error instanceof Error ? error.message : "Cannot advance." });
      }
      result = { ok: true };
    } else if (method === "PUT" && match[2] === "settings") {
      if (!organizer) return response(403, { error: "Organizer link required." });
      quiz = { ...quiz, ...quizSettingsSchema.parse(body) };
      result = { ok: true };
    } else if (method === "POST" && match[2] === "show-answers") {
      if (!organizer) return response(403, { error: "Organizer link required." });
      try {
        quiz = showQuizAnswers(quiz, now);
      } catch (error) {
        return response(400, { error: error instanceof Error ? error.message : "Cannot show." });
      }
      result = { ok: true };
    } else if (method === "POST" && match[2] === "reset") {
      if (!organizer) return response(403, { error: "Organizer link required." });
      const { version } = z.object({ version: z.number().int().min(0) }).parse(body);
      if (version !== item.game.version)
        return response(409, { error: "The quiz has changed. Please try again." });
      quiz = resetQuiz(quiz);
      result = { ok: true };
    } else return response(404, { error: "Not found." });

    if (quiz !== item.game) {
      quiz = { ...quiz, version: item.game.version + 1 };
      try {
        await store.update(pk, item.game.version, quiz, expires());
      } catch (error) {
        if (error instanceof Error && error.name === "ConditionalCheckFailedException") {
          await new Promise((resolve) =>
            setTimeout(resolve, 5 + Math.random() * Math.min(100, 10 * (attempt + 1))),
          );
          continue;
        }
        throw error;
      }
      if (notify) await store.notify(id);
    }
    if (method === "GET" && !match[2]) {
      result = organizer
        ? {
            ...quiz,
            players: quiz.players.map((p) => ({
              id: p.id,
              name: p.name,
              score: p.score,
              seenAt: p.seenAt,
            })),
            serverNow: Date.now(),
          }
        : publicQuiz(quiz, event.headers["x-player-token"]);
    }
    return response(200, result);
  }
  return response(409, { error: "The quiz is busy. Please try again." });
}
