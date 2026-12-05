// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { QuizInput } from "../../shared/quiz";
import { api } from "../lib/api";
import { LanguageProvider } from "../lib/language";
import { QuizEditor } from "./quiz-editor";

vi.mock("../lib/api", () => ({
  api: { updateQuiz: vi.fn().mockRejectedValue(new Error("Save stopped")) },
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("enables scoreboards on new questions except the last, even with a trailing title", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(createElement(LanguageProvider, null, createElement(QuizEditor))),
    );
    const toggles = () =>
      container.querySelectorAll<HTMLInputElement>(".quiz-scoreboard-toggle input");
    expect(toggles()).toHaveLength(0);
    expect(container.textContent).not.toContain("Add scoreboard");
    const add = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Add question"),
    );
    if (!add) throw new Error("Missing add question button");
    await act(async () => add.click());
    expect(toggles()).toHaveLength(1);
    expect(toggles()[0].checked).toBe(true);
    const addTitle = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Add title slide"),
    );
    if (!addTitle) throw new Error("Missing add title slide button");
    await act(async () => addTitle.click());
    expect(toggles()).toHaveLength(1);
    expect(toggles()[0].checked).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("keeps existing scoreboard placement and moves each question with its selected scoreboard", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const first = {
    type: "question" as const,
    question: "First",
    answers: ["A", "B", "C", "D"] as [string, string, string, string],
    correct: 0,
    seconds: 30,
  };
  const second = { ...first, question: "Second" };
  const input: QuizInput = {
    title: "Quiz",
    mode: "timed",
    steps: [{ type: "scoreboard" }, first, { type: "scoreboard" }, second],
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(
          LanguageProvider,
          null,
          createElement(QuizEditor, { existing: { id: "quiz", token: "secret", input } }),
        ),
      ),
    );
    const questions = () =>
      [...container.querySelectorAll<HTMLElement>(".quiz-editor form > section")].filter(
        (section) => section.querySelector(".quiz-answer-editor"),
      );
    const toggles = () =>
      container.querySelectorAll<HTMLInputElement>(".quiz-scoreboard-toggle input");
    expect([...toggles()].map((toggle) => toggle.checked)).toEqual([true]);
    const moveUp = questions()[1].querySelector<HTMLButtonElement>('button[aria-label="Move up"]');
    if (!moveUp) throw new Error("Missing reorder control");
    await act(async () => moveUp.click());
    expect([...toggles()].map((toggle) => toggle.checked)).toEqual([false]);
    await act(async () => toggles()[0].click());
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing quiz form");
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(api.updateQuiz).toHaveBeenCalledWith("quiz", "secret", {
      ...input,
      steps: [{ type: "scoreboard" }, second, { type: "scoreboard" }, first],
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("allows a final question without a scoreboard at the 50-step limit", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const input: QuizInput = {
    title: "Quiz",
    mode: "correct",
    steps: Array.from({ length: 49 }, (_, i) => ({ type: "title" as const, title: `Slide ${i}` })),
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(
          LanguageProvider,
          null,
          createElement(QuizEditor, { existing: { id: "quiz", token: "secret", input } }),
        ),
      ),
    );
    const add = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Add question"),
    );
    if (!add) throw new Error("Missing add question button");
    expect(add.disabled).toBe(false);
    await act(async () => add.click());
    const toggle = () => container.querySelector<HTMLInputElement>(".quiz-scoreboard-toggle input");
    expect(toggle()).toBeNull();
    expect(add.disabled).toBe(true);
    expect(container.textContent).toContain("at most 50 steps");
    const remove = [
      ...container.querySelectorAll<HTMLButtonElement>(
        ".quiz-step-head button[aria-label='Remove step']",
      ),
    ][0];
    await act(async () => remove.click());
    await act(async () => add.click());
    expect(toggle()?.checked).toBe(false);
    expect(toggle()?.disabled).toBe(true);
    const removeAnother = container.querySelector<HTMLButtonElement>(
      ".quiz-step-head button[aria-label='Remove step']",
    );
    if (!removeAnother) throw new Error("Missing remove control");
    await act(async () => removeAnother.click());
    expect(toggle()?.disabled).toBe(false);
    await act(async () => toggle()?.click());
    expect(toggle()?.checked).toBe(true);
    expect(add.disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("removes a legacy scoreboard after the last question when saving, even before a title", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const question = {
    type: "question" as const,
    question: "Last",
    answers: ["A", "B", "C", "D"] as [string, string, string, string],
    correct: 0,
    seconds: 30,
  };
  const title = { type: "title" as const, title: "Closing" };
  const input: QuizInput = {
    title: "Quiz",
    mode: "timed",
    steps: [question, { type: "scoreboard" }, title],
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(
          LanguageProvider,
          null,
          createElement(QuizEditor, { existing: { id: "quiz", token: "secret", input } }),
        ),
      ),
    );
    expect(container.querySelector(".quiz-scoreboard-toggle")).toBeNull();
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing quiz form");
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(api.updateQuiz).toHaveBeenCalledWith("quiz", "secret", {
      ...input,
      steps: [question, title],
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("selects one correct answer per question and saves it when questions are reordered", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const input: QuizInput = {
    title: "Quiz",
    mode: "timed",
    steps: [
      {
        type: "question",
        question: "First",
        answers: ["A", "B", "C", "D"],
        correct: 0,
        seconds: 30,
      },
      {
        type: "question",
        question: "Second",
        answers: ["E", "F", "G", "H"],
        correct: 1,
        seconds: 25,
      },
    ],
  };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(
          LanguageProvider,
          null,
          createElement(QuizEditor, { existing: { id: "quiz", token: "secret", input } }),
        ),
      ),
    );
    const questions = () =>
      [...container.querySelectorAll<HTMLElement>(".quiz-editor form > section")].filter(
        (section) => section.querySelector(".quiz-answer-editor"),
      );
    const radio = (section: HTMLElement, letter: string) => {
      const element = section.querySelector<HTMLInputElement>(
        `input[aria-label="Mark answer ${letter} as correct"]`,
      );
      if (!element) throw new Error("Missing correct-answer control");
      return element;
    };
    expect(container.querySelector("select")).toBeNull();
    expect(container.querySelector('button[aria-label="Time limit: 30 seconds"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="Time limit: 25 seconds"]')).not.toBeNull();
    expect(radio(questions()[0], "A").checked).toBe(true);
    await act(async () => radio(questions()[0], "C").click());
    expect(radio(questions()[0], "C").checked).toBe(true);
    expect(radio(questions()[0], "A").checked).toBe(false);
    expect(radio(questions()[1], "B").checked).toBe(true);
    expect(
      radio(questions()[0], "C").closest(".quiz-answer-field")?.classList.contains("is-correct"),
    ).toBe(true);
    const moveDown = questions()[0].querySelector<HTMLButtonElement>(
      'button[aria-label="Move down"]',
    );
    if (!moveDown) throw new Error("Missing reorder control");
    await act(async () => moveDown.click());
    expect(radio(questions()[0], "B").checked).toBe(true);
    expect(radio(questions()[1], "C").checked).toBe(true);
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing quiz form");
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(api.updateQuiz).toHaveBeenCalledWith("quiz", "secret", {
      ...input,
      steps: [input.steps[1], { ...input.steps[0], correct: 2 }],
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
