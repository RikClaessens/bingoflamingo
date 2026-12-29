import { describe, expect, it } from "vitest";
import {
  advanceQuiz,
  answerQuiz,
  createQuizSchema,
  gradeOpenAnswers,
  newQuiz,
  normalizeOpenAnswer,
  openAnswerGroups,
  resetQuiz,
  showQuizAnswers,
  updateQuizClock,
  youtubeVideoId,
  type Quiz,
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
  it("validates section boundaries without changing existing title slides", () => {
    const input = {
      title: "Test",
      mode: "correct",
      steps: [
        { type: "title", title: "Introduction" },
        { type: "title", title: "Round", sectionSize: 2 },
        question,
        { type: "scoreboard" },
      ],
    };
    expect(createQuizSchema.parse(input).steps).toEqual(input.steps);
    expect(createQuizSchema.safeParse({ ...input, steps: [input.steps[1]] }).success).toBe(false);
    expect(
      createQuizSchema.safeParse({
        ...input,
        steps: [
          { type: "title", title: "Round", sectionSize: 1 },
          { type: "title", title: "Other" },
        ],
      }).success,
    ).toBe(false);
    expect(
      createQuizSchema.safeParse({
        ...input,
        steps: [{ type: "title", title: "Round", sectionSize: 1 }, { type: "scoreboard" }],
      }).success,
    ).toBe(false);
  });

  it("requires at least one accepted open answer", () => {
    const open = {
      type: "question",
      question: "Capital?",
      questionType: "open",
      answers: ["Paris"],
      seconds: 30,
    };
    expect(
      createQuizSchema.safeParse({ title: "Test", mode: "correct", steps: [open] }).success,
    ).toBe(true);
    expect(
      createQuizSchema.safeParse({
        title: "Test",
        mode: "correct",
        steps: [{ ...open, answers: [] }],
      }).success,
    ).toBe(false);
    expect(normalizeOpenAnswer("  PaRiS  ")).toBe("paris");
    expect(normalizeOpenAnswer("Par is")).not.toBe("paris");
  });

  it.each(["timed", "correct"] as const)(
    "reviews open answers before applying %s scores",
    (mode) => {
      const step = {
        type: "question" as const,
        questionType: "open" as const,
        question: "Capital?",
        answers: ["Paris"],
        seconds: 30,
      };
      let quiz: Quiz = {
        ...newQuiz("quiz", { title: "Test", mode, steps: [step] }),
        answerDelay: 0,
      };
      quiz.players = ["a", "b", "c"].map((id) => ({
        id,
        name: id,
        tokenHash: id,
        seenAt: 10000,
        score: 2,
      }));
      quiz = advanceQuiz(quiz, 10000);
      quiz = answerQuiz(quiz, "a", "  PARIS ", 13000);
      quiz = answerQuiz(quiz, "b", "Lutetia", 28000);
      quiz = answerQuiz(quiz, "c", "Lutetia", 28000);
      expect(quiz.phase).toBe("review");
      expect(quiz.players.map((player) => player.score)).toEqual([2, 2, 2]);
      expect(openAnswerGroups(quiz.answers).map((group) => group.playerIds.length)).toEqual([1, 2]);
      expect(() => advanceQuiz(quiz, 28000)).toThrow();
      expect(() => gradeOpenAnswers(quiz, [{ text: "Lutetia", correct: true }])).toThrow();
      const graded = gradeOpenAnswers(quiz, [
        { text: "  PARIS ", correct: false },
        { text: "Lutetia", correct: true },
      ]);
      expect(graded.phase).toBe("results");
      expect(graded.players.map((player) => player.score)).toEqual(
        mode === "timed" ? [2, 502, 502] : [2, 3, 3],
      );
      expect(() => gradeOpenAnswers(graded, [])).toThrow();
    },
  );

  it("sends timed-out open questions, including unanswered ones, to review", () => {
    const step = {
      type: "question" as const,
      questionType: "open" as const,
      question: "Capital?",
      answers: ["Paris"],
      seconds: 5,
    };
    const quiz = advanceQuiz(
      { ...newQuiz("quiz", { title: "Test", mode: "timed", steps: [step] }), answerDelay: 0 },
      10000,
    );
    expect(updateQuizClock(quiz, 18000).phase).toBe("review");
    expect(gradeOpenAnswers(updateQuizClock(quiz, 18000), []).phase).toBe("results");
  });

  it("accepts two to four consecutive answers and requires the correct answer to exist", () => {
    const input = {
      title: "Test",
      mode: "correct",
      steps: [{ ...question, answers: ["A", "B"] }],
    };
    expect(createQuizSchema.safeParse(input).success).toBe(true);
    expect(
      createQuizSchema.safeParse({ ...input, steps: [{ ...question, answers: ["A"] }] }).success,
    ).toBe(false);
    expect(
      createQuizSchema.safeParse({ ...input, steps: [{ ...question, answers: ["A", "B", "C"] }] })
        .success,
    ).toBe(true);
    expect(
      createQuizSchema.safeParse({
        ...input,
        steps: [{ ...question, answers: ["A", "B", "", "D"] }],
      }).success,
    ).toBe(false);
    expect(
      createQuizSchema.safeParse({
        ...input,
        steps: [{ ...question, answers: ["A", "B"], correct: 2 }],
      }).success,
    ).toBe(false);
  });

  it("rejects choices that do not exist on a two-answer question", () => {
    const quiz = newQuiz("quiz", {
      title: "Test",
      mode: "correct",
      steps: [{ ...question, answers: ["A", "B"] }],
    });
    quiz.players = [{ id: "a", name: "A", tokenHash: "a", seenAt: 10000, score: 0 }];
    const current = advanceQuiz({ ...quiz, answerDelay: 0 }, 10000);
    expect(() => answerQuiz(current, "a", 2, 13000)).toThrow("Invalid answer.");
    expect(answerQuiz(current, "a", 1, 13000).players[0].score).toBe(1);
  });

  it("plays an optional fragment between results and the correct answer", () => {
    const clip = { url: "https://youtu.be/abcdefghijk", start: 17, duration: 12 };
    const quiz = newQuiz("quiz", {
      title: "Test",
      mode: "correct",
      steps: [{ ...question, clip }],
    });
    const results = { ...advanceQuiz(quiz, 0), phase: "results" as const };
    const fragment = advanceQuiz(results, 1000);
    expect(fragment).toMatchObject({ phase: "clip", step: 0, answers: results.answers });
    expect(advanceQuiz(fragment, 2000).phase).toBe("reveal");
  });

  it("validates YouTube URLs and fragment boundaries", () => {
    const input = {
      title: "Test",
      mode: "correct",
      steps: [
        {
          ...question,
          clip: { url: "https://www.youtube.com/watch?v=abcdefghijk", start: 5, duration: 10 },
        },
      ],
    };
    expect(createQuizSchema.safeParse(input).success).toBe(true);
    expect(youtubeVideoId("https://youtube.com.evil.test/watch?v=abcdefghijk")).toBeNull();
    expect(youtubeVideoId("https://youtu.be/abcdefghijk?t=30")).toBe("abcdefghijk");
    expect(
      createQuizSchema.safeParse({
        ...input,
        steps: [{ ...question, clip: { ...input.steps[0].clip, duration: 0 } }],
      }).success,
    ).toBe(false);
    expect(
      createQuizSchema.safeParse({
        ...input,
        steps: [{ ...question, clip: { ...input.steps[0].clip, start: -1 } }],
      }).success,
    ).toBe(false);
  });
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
