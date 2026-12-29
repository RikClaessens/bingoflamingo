// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { OrganizerQuiz, PublicQuiz } from "../../shared/quiz";
import { api } from "../lib/api";
import { LanguageProvider } from "../lib/language";
import { QuizHost, QuizPlayer, QuizScreen } from "./quiz-live";

const live = vi.hoisted(() => ({ quiz: undefined as PublicQuiz | OrganizerQuiz | undefined }));
const fireworks = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock("fireworks-js", () => ({
  Fireworks: class {
    start = fireworks.start;
    stop = fireworks.stop;
  },
}));
vi.mock("../lib/quiz-live", () => ({
  useQuizLive: () => ({ quiz: live.quiz, connected: true, error: "", refresh: vi.fn() }),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("groups open answers, sorts unmatched first and submits quizmaster overrides", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const grade = vi.spyOn(api, "gradeQuiz").mockResolvedValue({ ok: true });
  window.history.replaceState(null, "", "#secret");
  live.quiz = {
    id: "quiz",
    title: "Quiz",
    mode: "correct",
    phase: "review",
    version: 1,
    step: 0,
    round: 0,
    steps: [
      {
        type: "question",
        questionType: "open",
        question: "Capital?",
        answers: ["Paris"],
        seconds: 30,
      },
    ],
    startsAt: Date.now(),
    eligible: ["a", "b", "c"],
    answers: [
      { playerId: "a", choice: " paris ", score: 0, pendingScore: 1 },
      { playerId: "b", choice: "Lutetia", score: 0, pendingScore: 1 },
      { playerId: "c", choice: "Lutetia", score: 0, pendingScore: 1 },
    ],
    players: ["a", "b", "c"].map((id) => ({ id, name: id, score: 0, seenAt: Date.now() })),
    serverNow: Date.now(),
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizHost, { id: "quiz" }))),
    );
    const groups = container.querySelectorAll(".quiz-review-group");
    expect(groups).toHaveLength(2);
    expect(groups[0].textContent).toContain("Lutetia");
    expect(groups[0].querySelectorAll(".quiz-open-person")).toHaveLength(2);
    const toggle = groups[0].querySelector("button");
    if (!toggle) throw new Error("Missing grade control");
    await act(async () => toggle.click());
    const submit = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Submit grades",
    );
    if (!submit) throw new Error("Missing submit button");
    await act(async () => submit.click());
    expect(grade).toHaveBeenCalledWith("quiz", "secret", 0, 0, [
      { text: " paris ", correct: true },
      { text: "Lutetia", correct: true },
    ]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.history.replaceState(null, "", location.pathname);
  }
});

it("lets players submit open answers and shows grouped avatars on the screen", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const submitAnswer = vi.spyOn(api, "answerQuiz").mockResolvedValue({ ok: true });
  localStorage.setItem("bingoflamingo.quiz.quiz", "player-token");
  const now = Date.now();
  const quiz: PublicQuiz = {
    id: "quiz",
    title: "Quiz",
    mode: "timed",
    phase: "question",
    version: 1,
    step: 0,
    round: 0,
    current: {
      type: "question",
      questionType: "open",
      question: "Capital?",
      answerAvailable: true,
      seconds: 30,
    },
    startsAt: now,
    answersAt: now,
    players: [
      { id: "a", name: "Alice", seenAt: now },
      { id: "b", name: "Bob", seenAt: now },
    ],
    answered: 0,
    eligible: 2,
    me: { id: "a", answered: false, eligible: true },
    serverNow: now,
  };
  live.quiz = quiz;
  const player = document.createElement("div");
  const screen = document.createElement("div");
  document.body.append(player, screen);
  const playerRoot = createRoot(player);
  const screenRoot = createRoot(screen);
  try {
    await act(async () => {
      playerRoot.render(
        createElement(LanguageProvider, null, createElement(QuizPlayer, { id: "quiz" })),
      );
      screenRoot.render(
        createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" })),
      );
    });
    const input = player.querySelector<HTMLInputElement>("input");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!input || !setter) throw new Error("Missing open answer input");
    await act(async () => {
      setter.call(input, "Paris");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const form = player.querySelector("form");
    if (!form) throw new Error("Missing answer form");
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(submitAnswer).toHaveBeenCalledWith("quiz", "player-token", "Paris", 0, 0);
    live.quiz = {
      ...quiz,
      phase: "review",
      openAnswers: [{ text: "Paris", playerIds: ["a", "b"] }],
    };
    await act(async () =>
      screenRoot.render(
        createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" })),
      ),
    );
    expect(screen.querySelectorAll(".quiz-open-bubble")).toHaveLength(1);
    expect(screen.querySelectorAll(".quiz-open-person")).toHaveLength(2);
    expect(screen.textContent).toContain("Paris");
  } finally {
    await act(async () => {
      playerRoot.unmount();
      screenRoot.unmount();
    });
    player.remove();
    screen.remove();
    localStorage.removeItem("bingoflamingo.quiz.quiz");
  }
});

it("shows only the available answers on the screen and player page", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const now = Date.now();
  live.quiz = {
    id: "quiz",
    title: "Quiz",
    mode: "correct",
    phase: "question",
    version: 1,
    step: 0,
    round: 0,
    current: { type: "question", question: "Which?", answers: ["Yes", "No"], seconds: 30 },
    startsAt: now,
    players: [],
    answered: 0,
    eligible: 1,
    me: { id: "player", answered: false, eligible: true },
    serverNow: now,
  };
  const screen = document.createElement("div");
  const player = document.createElement("div");
  document.body.append(screen, player);
  const screenRoot = createRoot(screen);
  const playerRoot = createRoot(player);
  try {
    await act(async () => {
      screenRoot.render(
        createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" })),
      );
      playerRoot.render(
        createElement(LanguageProvider, null, createElement(QuizPlayer, { id: "quiz" })),
      );
    });
    expect(screen.querySelectorAll(".quiz-option")).toHaveLength(2);
    expect(player.querySelectorAll("button.quiz-option")).toHaveLength(2);
    live.quiz = { ...live.quiz, phase: "results", distribution: [1, 0] };
    await act(async () =>
      screenRoot.render(
        createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" })),
      ),
    );
    expect(screen.querySelectorAll(".quiz-result")).toHaveLength(2);
  } finally {
    await act(async () => {
      screenRoot.unmount();
      playerRoot.unmount();
    });
    screen.remove();
    player.remove();
  }
});

it("plays the configured fragment only on the big screen and removes it when revealing the answer", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const clip = { url: "https://youtu.be/abcdefghijk", start: 15, duration: 7 };
  live.quiz = {
    id: "quiz",
    title: "Quiz",
    mode: "correct",
    phase: "clip",
    version: 1,
    step: 0,
    round: 0,
    current: { type: "question", question: "Which?", seconds: 30, clip },
    startsAt: null,
    players: [],
    answered: 0,
    eligible: 0,
    me: { id: "player", answered: true, eligible: true },
    serverNow: Date.now(),
  };
  const screen = document.createElement("div");
  const player = document.createElement("div");
  document.body.append(screen, player);
  const screenRoot = createRoot(screen);
  const playerRoot = createRoot(player);
  try {
    await act(async () => {
      screenRoot.render(
        createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" })),
      );
      playerRoot.render(
        createElement(LanguageProvider, null, createElement(QuizPlayer, { id: "quiz" })),
      );
    });
    const frame = screen.querySelector("iframe");
    if (!frame) throw new Error("Missing video");
    const url = new URL(frame.src);
    expect(url.searchParams.get("start")).toBe("15");
    expect(url.searchParams.get("end")).toBe("22");
    expect(url.searchParams.get("autoplay")).toBe("1");
    expect(frame.getAttribute("allow")).toContain("autoplay");
    expect(player.querySelector("iframe")).toBeNull();
    live.quiz = {
      ...live.quiz,
      phase: "reveal",
      current: {
        type: "question",
        question: "Which?",
        answers: ["A", "B", "C", "D"],
        correct: 1,
        seconds: 30,
      },
    };
    await act(async () =>
      screenRoot.render(
        createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" })),
      ),
    );
    expect(screen.querySelector("iframe")).toBeNull();
  } finally {
    await act(async () => {
      screenRoot.unmount();
      playerRoot.unmount();
    });
    screen.remove();
    player.remove();
  }
});

it("holds the previous scoreboard for one second, then springs to the new scores over 1.5 seconds", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  let now = 100000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const previous = [
    { id: "a", name: "Alice", score: 100 },
    { id: "b", name: "Bob", score: 50 },
  ];
  const current = [
    { id: "a", name: "Alice", score: 200 },
    { id: "b", name: "Bob", score: 300 },
  ];
  live.quiz = {
    id: "quiz",
    title: "Quiz",
    mode: "timed",
    phase: "slide",
    version: 1,
    step: 1,
    round: 0,
    current: { type: "scoreboard" },
    startsAt: null,
    players: [],
    answered: 0,
    eligible: 0,
    scoreboard: { previous, current, startedAt: now },
    serverNow: now,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const tick = async (time: number) => {
    now = time;
    const callback = frame;
    if (!callback) throw new Error("Missing scoreboard animation frame");
    frame = undefined;
    await act(async () => callback(time));
  };
  const row = (name: string) =>
    [...container.querySelectorAll<HTMLElement>(".quiz-animated-rank")].find((element) =>
      element.textContent?.includes(name),
    );
  try {
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
    expect(container.querySelector(".quiz-big-screen-finished")).toBeNull();
    expect(container.querySelector("h1")?.textContent).toBe("Scoreboard");
    expect(row("Alice")?.querySelector("b")?.textContent).toBe("100");
    expect(row("Alice")?.classList.contains("quiz-rank-leader")).toBe(true);
    expect(row("Bob")?.classList.contains("quiz-rank-leader")).toBe(false);
    expect(row("Bob")?.style.transform).toBe("translateY(4rem)");
    await tick(100999);
    expect(row("Bob")?.querySelector("b")?.textContent).toBe("50");
    expect(container.querySelector(".quiz-rank-up")).toBeNull();
    await tick(101450);
    expect(parseFloat(row("Bob")?.style.transform.replace("translateY(", "") ?? "")).toBeLessThan(
      0,
    );
    await tick(101750);
    expect(row("Bob")?.querySelector("b")?.textContent).toBe("175");
    expect(row("Bob")?.classList.contains("quiz-rank-leader")).toBe(true);
    expect(row("Alice")?.classList.contains("quiz-rank-leader")).toBe(false);
    expect(row("Bob")?.querySelector(".quiz-rank-up")?.textContent).toContain("1");
    expect(row("Alice")?.querySelector(".quiz-rank-down")?.textContent).toContain("1");
    await tick(102500);
    expect(row("Bob")?.querySelector("b")?.textContent).toBe("300");
    expect(row("Bob")?.style.transform).toBe("translateY(0rem)");
    expect(row("Alice")?.style.transform).toBe("translateY(4rem)");
    expect(frame).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("fades players in and out of the player top five as their standings change", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  let now = 100000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const previous = Array.from({ length: 6 }, (_, i) => ({
    id: `${i}`,
    name: `Player ${i}`,
    score: 6 - i,
  }));
  const current = previous.map((player) => (player.id === "5" ? { ...player, score: 10 } : player));
  live.quiz = {
    id: "quiz",
    title: "Quiz",
    mode: "timed",
    phase: "slide",
    version: 1,
    step: 0,
    round: 0,
    current: { type: "scoreboard" },
    startsAt: null,
    players: [],
    answered: 0,
    eligible: 0,
    scoreboard: { previous, current, startedAt: now },
    me: { id: "5", answered: false, eligible: false },
    serverNow: now,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const row = (name: string) =>
    [...container.querySelectorAll<HTMLElement>(".quiz-animated-rank")].find((item) =>
      item.textContent?.includes(name),
    );
  const tick = async (time: number) => {
    now = time;
    const callback = frame;
    if (!callback) throw new Error("Missing scoreboard animation frame");
    frame = undefined;
    await act(async () => callback(time));
  };
  try {
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizPlayer, { id: "quiz" }))),
    );
    expect(row("Player 5")?.style.opacity).toBe("0");
    expect(row("Player 4")?.style.opacity).toBe("1");
    await tick(101750);
    expect(row("Player 5")?.style.opacity).toBe("0.5");
    expect(row("Player 4")?.style.opacity).toBe("0.5");
    await tick(102500);
    expect(row("Player 5")?.style.opacity).toBe("1");
    expect(row("Player 4")).toBeUndefined();
    expect(container.querySelectorAll(".quiz-animated-rank")).toHaveLength(5);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("reveals the final podium in order and runs fireworks only for the winner", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  let now = 100000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const players = [
    { id: "a", name: "First", score: 3 },
    { id: "b", name: "Second", score: 2 },
    { id: "c", name: "Third", score: 1 },
  ];
  live.quiz = {
    id: "quiz",
    title: "Quiz",
    mode: "correct",
    phase: "finished",
    version: 1,
    step: 1,
    round: 0,
    startsAt: null,
    players: [],
    answered: 0,
    eligible: 0,
    scoreboard: { previous: [], current: players, startedAt: now },
    serverNow: now,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const place = (rank: number) =>
    container.querySelector<HTMLElement>(`.quiz-podium-place-${rank}`);
  const tick = async (time: number) => {
    now = time;
    const callback = frame;
    if (!callback) throw new Error("Missing podium animation frame");
    frame = undefined;
    await act(async () => callback(time));
  };
  try {
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
    expect(container.querySelector(".quiz-big-screen-finished")).not.toBeNull();
    expect(container.textContent).not.toContain("Quiz finished");
    expect(container.querySelector(".quiz-animated-leaderboard")).toBeNull();
    expect(container.querySelectorAll(".quiz-podium-block")).toHaveLength(3);
    expect(container.querySelectorAll('.quiz-podium-person[aria-hidden="true"]')).toHaveLength(3);
    await tick(101001);
    expect(
      parseFloat(
        place(3)?.querySelector<HTMLElement>(".quiz-podium-person")?.style.transform.slice(11) ??
          "",
      ),
    ).toBeGreaterThan(99);
    await tick(101150);
    expect(place(3)?.querySelector("strong")?.textContent).toBe("Third");
    const position = () =>
      parseFloat(
        place(3)?.querySelector<HTMLElement>(".quiz-podium-person")?.style.transform.slice(11) ??
          "",
      );
    expect(position()).toBeGreaterThan(0);
    expect(position()).toBeLessThan(40);
    expect(container.querySelector(".quiz-podium-spotlight")).toBeNull();
    expect(fireworks.start).not.toHaveBeenCalled();
    expect(place(2)?.querySelector(".quiz-podium-person")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    await tick(101450);
    expect(position()).toBeLessThan(0);
    await tick(101750);
    expect(place(3)?.querySelector(".quiz-podium-dust")).not.toBeNull();
    expect(place(3)?.querySelector<HTMLElement>(".quiz-podium-block")?.style.transform).not.toBe(
      "scaleY(1)",
    );
    await tick(102500);
    expect(place(3)?.querySelector<HTMLElement>(".quiz-podium-person")?.style.opacity).toBe("1");
    expect(position()).toBe(0);
    expect(place(2)?.querySelector(".quiz-podium-person")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    await tick(103000);
    expect(place(2)?.querySelector("strong")?.textContent).toBe("Second");
    expect(place(1)?.querySelector(".quiz-podium-person")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    await tick(104000);
    expect(place(2)?.querySelector<HTMLElement>(".quiz-podium-person")?.style.opacity).toBe("1");
    await tick(104500);
    expect(place(1)?.querySelector("strong")?.textContent).toBe("First");
    expect(container.querySelector(".quiz-fireworks")).not.toBeNull();
    expect(fireworks.start).toHaveBeenCalledTimes(1);
    await tick(105500);
    expect(place(1)?.querySelector<HTMLElement>(".quiz-podium-person")?.style.opacity).toBe("1");
    now = 160000;
    live.quiz = { ...live.quiz!, serverNow: now };
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
    expect(container.querySelector(".quiz-fireworks")).not.toBeNull();
    expect(fireworks.stop).not.toHaveBeenCalled();
    expect(frame).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
  expect(fireworks.stop).toHaveBeenCalledWith(true);
});

it("starts fireworks when opening a finished quiz after the reveal", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const now = Date.now();
  live.quiz = {
    id: "quiz",
    title: "Quiz",
    mode: "correct",
    phase: "finished",
    version: 1,
    step: 1,
    round: 0,
    startsAt: null,
    players: [],
    answered: 0,
    eligible: 0,
    scoreboard: {
      previous: [],
      current: [{ id: "a", name: "Winner", score: 1 }],
      startedAt: now - 60000,
    },
    serverNow: now,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
    expect(container.querySelector(".quiz-fireworks")).not.toBeNull();
    expect(fireworks.start).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
  expect(fireworks.stop).toHaveBeenCalledWith(true);
});

it("shows players the top five or three plus their own rank, and a final podium on the big screen", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const now = Date.now();
  const players = Array.from({ length: 7 }, (_, i) => ({
    id: `${i}`,
    name: `Player ${i + 1}`,
    score: 7 - i,
    seenAt: now,
  }));
  const quiz: PublicQuiz = {
    id: "quiz",
    title: "Quiz",
    mode: "correct",
    phase: "slide",
    version: 1,
    step: 0,
    round: 0,
    current: { type: "scoreboard" },
    startsAt: null,
    players,
    answered: 0,
    eligible: 0,
    scoreboard: {
      previous: [],
      current: players.map(({ id, name, score }) => ({ id, name, score })),
      startedAt: now - 9000,
    },
    me: { id: "6", answered: false, eligible: false },
    serverNow: now,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    live.quiz = quiz;
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizPlayer, { id: "quiz" }))),
    );
    expect(container.textContent).toContain("7 players");
    expect(container.querySelectorAll(".quiz-animated-rank")).toHaveLength(5);
    expect(container.querySelector(".quiz-rank-self")?.textContent).toContain("Your position");
    expect(container.querySelector(".quiz-rank-self")?.textContent).toContain("7");
    live.quiz = { ...quiz, phase: "finished", step: 1, current: undefined };
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizPlayer, { id: "quiz" }))),
    );
    expect(container.querySelector(".quiz-center h1")?.textContent).toBe("Quiz finished");
    expect(container.querySelectorAll(".quiz-animated-rank")).toHaveLength(3);
    expect(container.querySelector(".quiz-rank-self")?.textContent).toContain("Your position");
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
    expect(container.querySelectorAll(".quiz-podium-place")).toHaveLength(3);
    expect(container.querySelector(".quiz-podium-place-1")?.textContent).toContain("Player 1");
    expect(container.querySelector(".quiz-podium-place-2")?.textContent).toContain("Player 2");
    expect(container.querySelector(".quiz-podium-place-3")?.textContent).toContain("Player 3");
    expect(container.querySelector(".quiz-fireworks")).toBeNull();
    expect(container.querySelector(".quiz-podium-dust")).toBeNull();
    expect(container.querySelector<HTMLElement>(".quiz-podium-person")?.style.transform).toBe(
      "translateY(0%)",
    );
    expect(fireworks.start).not.toHaveBeenCalled();
    live.quiz = {
      ...live.quiz,
      scoreboard: { previous: [], current: quiz.scoreboard!.current.slice(0, 2), startedAt: now },
      serverNow: now,
    };
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
    expect(container.querySelectorAll(".quiz-podium-person strong")).toHaveLength(2);
    expect(container.querySelector(".quiz-podium-place-3 strong")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("animates results once per question, then reveals the correct answer without restarting", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const now = Date.now();
  const question: Extract<NonNullable<PublicQuiz["current"]>, { type: "question" }> = {
    type: "question",
    question: "Question?",
    answers: ["A", "B", "C", "D"],
    seconds: 30,
  };
  const quiz: PublicQuiz = {
    id: "quiz",
    title: "Quiz",
    mode: "timed",
    round: 0,
    phase: "results",
    version: 1,
    step: 0,
    current: question,
    startsAt: null,
    players: [],
    answered: 5,
    eligible: 5,
    distribution: [4, 1, 0, 0],
    serverNow: now,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (value: PublicQuiz) => {
    live.quiz = value;
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
  };
  const tick = async (time: number) => {
    const callback = frame;
    if (!callback) throw new Error("Missing animation frame");
    frame = undefined;
    await act(async () => callback(time));
  };
  try {
    await render(quiz);
    const rows = () => container.querySelectorAll<HTMLElement>(".quiz-result");
    const fill = (index: number) => rows()[index].querySelector<HTMLElement>(".quiz-result-fill");
    expect(rows()[0].querySelector('strong[aria-hidden="true"]')?.textContent).toBe("0");
    expect(rows()[0].querySelector(".sr-only")?.textContent).toBe("Answers: 4");
    expect(fill(0)?.style.width).toBe("0%");
    expect(container.querySelector(".quiz-result-correct")).toBeNull();
    await tick(0);
    await tick(800);
    expect(parseFloat(fill(0)?.style.width ?? "")).toBeGreaterThan(0);
    expect(parseFloat(fill(0)?.style.width ?? "")).toBeLessThan(100);
    await tick(1600);
    expect(rows()[0].querySelector('strong[aria-hidden="true"]')?.textContent).toBe("4");
    expect(fill(0)?.style.width).toBe("100%");
    expect(fill(1)?.style.width).toBe("25%");
    expect(fill(2)?.style.width).toBe("0%");
    await render({ ...quiz, phase: "reveal", current: { ...question, correct: 1 } });
    expect(rows()[1].classList.contains("quiz-result-correct")).toBe(true);
    expect(rows()[0].classList.contains("quiz-result-correct")).toBe(false);
    expect(fill(0)?.style.width).toBe("100%");
    expect(frame).toBeUndefined();
    await render({ ...quiz, step: 1 });
    expect(container.querySelector<HTMLElement>(".quiz-result-fill")?.style.width).toBe("0%");
    expect(frame).toBeDefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("distinguishes answer buttons from results on the player screen", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const now = Date.now();
  const quiz: PublicQuiz = {
    id: "quiz",
    title: "Quiz",
    mode: "timed",
    round: 0,
    phase: "question",
    version: 1,
    step: 0,
    current: {
      type: "question",
      question: "Question?",
      answers: ["A", "B", "C", "D"],
      seconds: 30,
    },
    startsAt: now,
    players: [],
    answered: 1,
    eligible: 1,
    distribution: [1, 0, 0, 0],
    me: { id: "player", answered: false, eligible: true },
    serverNow: now,
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (value: PublicQuiz) => {
    live.quiz = value;
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizPlayer, { id: "quiz" }))),
    );
  };
  try {
    await render(quiz);
    expect(container.querySelectorAll("button.quiz-option")).toHaveLength(4);
    expect(container.querySelector(".quiz-result-list")).toBeNull();
    await render({ ...quiz, phase: "results" });
    expect(container.querySelectorAll("button.quiz-option")).toHaveLength(0);
    expect(container.querySelectorAll(".quiz-result")).toHaveLength(4);
    expect(container.querySelector<HTMLElement>(".quiz-result-fill")?.style.width).toBe("100%");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("shows circular animated critters sized for the number of online players", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const now = Date.now();
  const quiz: PublicQuiz = {
    id: "quiz",
    title: "Quiz",
    mode: "timed",
    round: 0,
    phase: "lobby",
    version: 1,
    step: -1,
    startsAt: null,
    players: [],
    answered: 0,
    eligible: 0,
    serverNow: now,
  };
  const players = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `${i}`, name: `Player ${i}`, seenAt: now }));
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (count: number) => {
    live.quiz = {
      ...quiz,
      players: [...players(count), { id: "offline", name: "Offline", seenAt: now - 30000 }],
    };
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizScreen, { id: "quiz" }))),
    );
    return container.querySelector<HTMLElement>(".quiz-critter");
  };
  try {
    const single = await render(1);
    if (!single) throw new Error("Missing lobby critter");
    const singleWidth = parseFloat(single.style.width);
    const src = single.querySelector<HTMLImageElement>("img")?.src;
    if (!src) throw new Error("Missing critter image");
    const svg = decodeURIComponent(src.slice(src.indexOf(",") + 1));
    expect(svg).toContain('rx="50" ry="50"');
    expect(svg).toContain("@keyframes");
    expect(svg).toContain("prefers-reduced-motion");
    expect(svg).toContain("translateY(");
    expect(svg).toContain("animation:2.3s");
    expect(svg).toContain("animation:1.13333s");
    expect(container.querySelectorAll(".quiz-critter")).toHaveLength(1);
    expect(container.textContent).not.toContain("Offline");

    const mediumWidth = parseFloat((await render(9))?.style.width ?? "");
    const secondSrc = container.querySelectorAll<HTMLImageElement>(".quiz-critter img")[1].src;
    expect(decodeURIComponent(secondSrc.slice(secondSrc.indexOf(",") + 1))).toContain(
      "animation:1.04s",
    );
    const largeWidth = parseFloat((await render(25))?.style.width ?? "");
    expect(singleWidth).toBeGreaterThan(mediumWidth);
    expect(mediumWidth).toBeGreaterThan(largeWidth);
    expect(largeWidth).toBeGreaterThanOrEqual(5);
    expect(container.querySelectorAll(".quiz-critter")).toHaveLength(25);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
