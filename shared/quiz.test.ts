import { describe, expect, it } from "vitest";
import {
  advanceQuiz,
  answerQuiz,
  newQuiz,
  resetQuiz,
  showQuizAnswers,
  updateQuizClock,
} from "./quiz";

const question = {
  type: "question" as const,
  question: "Which?",
  answers: ["A", "B", "C", "D"] as [string, string, string, string],
  correct: 1,
  seconds: 30,
};
function playing(mode: "timed" | "correct" = "timed", answerDelay: number | null = 0) {
  const quiz = { ...newQuiz("quiz", { title: "Test", mode, steps: [question] }), answerDelay };
  quiz.players = [
    { id: "a", name: "A", tokenHash: "a", seenAt: 10000, score: 0 },
    { id: "b", name: "B", tokenHash: "b", seenAt: 10000, score: 0 },
  ];
  return advanceQuiz(quiz, 10000);
}

describe("quiz progression", () => {
  it("uses a three second countdown and server-side scoring", () => {
    const quiz = playing();
    expect(() => answerQuiz(quiz, "a", 1, 12999)).toThrow();
    const first = answerQuiz(quiz, "a", 1, 20500);
    expect(first.players[0].score).toBe(750);
    expect(first.phase).toBe("question");
    const second = answerQuiz(first, "b", 0, 21000);
    expect(second.phase).toBe("results");
    expect(second.players[1].score).toBe(0);
    expect(advanceQuiz(second, 21000).phase).toBe("reveal");
    expect(advanceQuiz(advanceQuiz(second, 21000), 21000).phase).toBe("finished");
  });

  it("awards exactly 1000, 500, and 1 points at the start, halfway, and just before the deadline", () => {
    for (const [time, expected] of [
      [13000, 1000],
      [28000, 500],
      [42999, 1],
    ]) {
      const quiz = playing();
      quiz.players = quiz.players.map((player) => ({ ...player, seenAt: time }));
      expect(answerQuiz(quiz, "a", 1, time).players[0].score).toBe(expected);
    }
  });

  it("rejects late and duplicate answers and closes at the deadline", () => {
    const quiz = answerQuiz(playing(), "a", 1, 13000);
    expect(() => answerQuiz(quiz, "a", 1, 14000)).toThrow();
    expect(updateQuizClock(quiz, 43000).phase).toBe("results");
    expect(() => answerQuiz(quiz, "b", 1, 43000)).toThrow();
  });

  it("counts correct answers in the untimed scoring mode", () => {
    const quiz = answerQuiz(playing("correct"), "a", 1, 20000);
    expect(quiz.players[0].score).toBe(1);
  });

  it("does not wait for an unanswered player who went offline", () => {
    const quiz = answerQuiz(playing(), "a", 1, 14000);
    const online = {
      ...quiz,
      players: quiz.players.map((player) =>
        player.id === "a" ? { ...player, seenAt: 35000 } : player,
      ),
    };
    expect(updateQuizClock(online, 36000).phase).toBe("results");
  });

  it("holds an empty question open until the deadline", () => {
    const quiz = advanceQuiz(
      newQuiz("quiz", { title: "Test", mode: "timed", steps: [question] }),
      10000,
    );
    expect(updateQuizClock(quiz, 13000).phase).toBe("question");
    expect(updateQuizClock(quiz, 46000).phase).toBe("results");
  });

  it("delays answers by the default 3 seconds and starts the timer then", () => {
    const { answerDelay: _, ...legacy } = playing();
    const quiz = updateQuizClock(
      advanceQuiz({ ...legacy, phase: "lobby", step: -1 }, 10000),
      13000,
    );
    expect(quiz.answersAt).toBe(16000);
    expect(() => answerQuiz(quiz, "a", 1, 15000)).toThrow();
    expect(answerQuiz(quiz, "a", 1, 16000).answers).toHaveLength(1);
  });

  it("lets the quizmaster show the answers in manual mode", () => {
    const base = newQuiz("quiz", { title: "Test", mode: "timed", steps: [question] });
    const quiz = advanceQuiz({ ...base, answerDelay: null }, 10000);
    expect(quiz.answersAt).toBeNull();
    expect(updateQuizClock(quiz, 1000000).phase).toBe("question");
    expect(showQuizAnswers(updateQuizClock(quiz, 20000), 20000).answersAt).toBe(20000);
  });

  it("preserves the last scoreboard snapshot across slides and clears it on reset", () => {
    const quiz = newQuiz("quiz", {
      title: "Test",
      mode: "correct",
      steps: [{ type: "scoreboard" }, { type: "title", title: "Break" }, { type: "scoreboard" }],
    });
    quiz.players = [
      { id: "a", name: "A", tokenHash: "secret", seenAt: 10000, score: 2 },
      { id: "b", name: "B", tokenHash: "secret2", seenAt: 10000, score: 1 },
    ];
    const first = advanceQuiz(quiz, 10000);
    expect(first.scoreboard).toEqual({
      previous: [],
      current: [
        { id: "a", name: "A", score: 2 },
        { id: "b", name: "B", score: 1 },
      ],
      startedAt: 10000,
    });
    const breakSlide = advanceQuiz(first, 20000);
    const next = advanceQuiz(
      {
        ...breakSlide,
        players: breakSlide.players.map((player) =>
          player.id === "b" ? { ...player, score: 4 } : player,
        ),
      },
      30000,
    );
    expect(next.scoreboard?.previous).toEqual(first.scoreboard?.current);
    expect(next.scoreboard?.current[1].score).toBe(4);
    expect(next.scoreboard?.startedAt).toBe(30000);
    const reset = resetQuiz(next);
    expect(reset).toMatchObject({ phase: "lobby", step: -1, round: 1, eligible: [], answers: [] });
    expect(reset.scoreboard).toBeUndefined();
    expect(reset.players.map((player) => [player.tokenHash, player.score])).toEqual([
      ["secret", 0],
      ["secret2", 0],
    ]);
  });

  it("remembers a legacy scoreboard when advancing to a later question", () => {
    const quiz = newQuiz("quiz", {
      title: "Test",
      mode: "correct",
      steps: [{ type: "scoreboard" }, question, { type: "scoreboard" }],
    });
    quiz.players = [{ id: "a", name: "A", tokenHash: "secret", seenAt: 10000, score: 2 }];
    const legacy = { ...quiz, phase: "slide" as const, step: 0 };
    const next = advanceQuiz(legacy, 10000);
    expect(next.phase).toBe("countdown");
    expect(next.scoreboard?.current).toEqual([{ id: "a", name: "A", score: 2 }]);
  });
});
