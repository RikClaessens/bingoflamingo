import type { CreateGame, Game, WinRule, SpotifyTrack } from "../../shared/game";
import type { QuizInput, PublicQuiz, OrganizerQuiz, Quiz } from "../../shared/quiz";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  const result: unknown = await response.json();
  if (!response.ok) {
    const message =
      typeof result === "object" &&
      result !== null &&
      "error" in result &&
      typeof result.error === "string"
        ? result.error
        : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return result as T;
}

const body = (value: unknown) => JSON.stringify(value);
export const api = {
  createQuiz: (input: QuizInput) =>
    request<{ id: string; token: string }>("/quizzes", { method: "POST", body: body(input) }),
  updateQuiz: (id: string, token: string, input: QuizInput) =>
    request<{ ok: true }>(`/quizzes/${id}/setup`, {
      method: "PUT",
      headers: { "x-organizer-token": token },
      body: body(input),
    }),
  quiz: (id: string, playerToken?: string) =>
    request<PublicQuiz>(`/quizzes/${id}`, {
      headers: playerToken ? { "x-player-token": playerToken } : {},
    }),
  hostQuiz: (id: string, token: string) =>
    request<OrganizerQuiz>(`/quizzes/${id}`, { headers: { "x-organizer-token": token } }),
  joinQuiz: (id: string, name: string) =>
    request<{ id: string; token: string }>(`/quizzes/${id}/join`, {
      method: "POST",
      body: body({ name }),
    }),
  quizHeartbeat: (id: string, token: string) =>
    request<{ ok: true }>(`/quizzes/${id}/heartbeat`, {
      method: "POST",
      headers: { "x-player-token": token },
    }),
  answerQuiz: (id: string, token: string, choice: number | string, step: number, round: number) =>
    request<{ ok: true }>(`/quizzes/${id}/answer`, {
      method: "POST",
      headers: { "x-player-token": token },
      body: body({ choice, step, round }),
    }),
  gradeQuiz: (
    id: string,
    token: string,
    step: number,
    round: number,
    grades: { text: string; correct: boolean }[],
  ) =>
    request<{ ok: true }>(`/quizzes/${id}/grade`, {
      method: "POST",
      headers: { "x-organizer-token": token },
      body: body({ step, round, grades }),
    }),
  advanceQuiz: (id: string, token: string, step: number, phase: Quiz["phase"], round: number) =>
    request<{ ok: true }>(`/quizzes/${id}/advance`, {
      method: "POST",
      headers: { "x-organizer-token": token },
      body: body({ step, phase, round }),
    }),
  setQuizAnswerDelay: (id: string, token: string, answerDelay: number | null) =>
    request<{ ok: true }>(`/quizzes/${id}/settings`, {
      method: "PUT",
      headers: { "x-organizer-token": token },
      body: body({ answerDelay }),
    }),
  showQuizAnswers: (id: string, token: string) =>
    request<{ ok: true }>(`/quizzes/${id}/show-answers`, {
      method: "POST",
      headers: { "x-organizer-token": token },
    }),
  resetQuiz: (id: string, token: string, version: number) =>
    request<{ ok: true }>(`/quizzes/${id}/reset`, {
      method: "POST",
      headers: { "x-organizer-token": token },
      body: body({ version }),
    }),
  quizConfig: () => request<{ websocketUrl: string | null }>("/quiz-config"),
  create: (input: CreateGame) =>
    request<{ game: Game; token: string }>("/games", { method: "POST", body: body(input) }),
  game: (id: string) => request<Game>(`/games/${id}`),
  presence: (id: string, token: string) =>
    request<{ cards: number[] }>(`/games/${id}/presence`, {
      headers: { "x-organizer-token": token },
    }),
  heartbeat: (id: string, card: number) =>
    request<{ ok: true }>(`/games/${id}/heartbeat`, { method: "POST", body: body({ card }) }),
  draw: (game: Game, token: string, option: number, drawn: boolean) =>
    request<Game>(`/games/${game.id}/draws`, {
      method: "PATCH",
      headers: { "x-organizer-token": token },
      body: body({ version: game.version, option, drawn }),
    }),
  rules: (game: Game, token: string, rules: WinRule[]) =>
    request<Game>(`/games/${game.id}/rules`, {
      method: "PATCH",
      headers: { "x-organizer-token": token },
      body: body({ version: game.version, rules }),
    }),
  reset: (game: Game, token: string) =>
    request<Game>(`/games/${game.id}/reset`, {
      method: "PATCH",
      headers: { "x-organizer-token": token },
      body: body({ version: game.version }),
    }),
  youtube: (playlistId: string) =>
    request<{ entries: { title: string; videoId: string }[] }>("/youtube", {
      method: "POST",
      body: body({ playlistId }),
    }),
  spotify: (playlistId: string) =>
    request<{ entries: SpotifyTrack[] }>("/spotify", {
      method: "POST",
      body: body({ playlistId }),
    }),
  feedback: (input: { message: string; name: string; email: string; website: string }) =>
    request<{ ok: true }>("/feedback", { method: "POST", body: body(input) }),
};
