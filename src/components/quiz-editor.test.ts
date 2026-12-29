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

it("switches question type and saves multiple accepted answers", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const input: QuizInput = {
    title: "Quiz",
    mode: "correct",
    steps: [
      { type: "question", question: "Capital?", answers: ["A", "B"], correct: 0, seconds: 30 },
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
    const button = (text: string) => {
      const found = [...container.querySelectorAll("button")].find(
        (entry) => entry.textContent?.trim() === text,
      );
      if (!found) throw new Error(`Missing ${text}`);
      return found;
    };
    await act(async () => button("Open question").click());
    await act(async () => button("Add accepted answer").click());
    const inputs = [...container.querySelectorAll<HTMLInputElement>(".quiz-answer-editor input")];
    expect(inputs).toHaveLength(2);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setter) throw new Error("Missing input setter");
    await act(async () => {
      setter.call(inputs[0], "Paris");
      inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
      setter.call(inputs[1], "City of Light");
      inputs[1].dispatchEvent(new Event("input", { bubbles: true }));
    });
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing form");
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(api.updateQuiz).toHaveBeenCalledWith("quiz", "secret", {
      ...input,
      steps: [{ ...input.steps[0], questionType: "open", answers: ["Paris", "City of Light"] }],
    });
    await act(async () => button("Multiple choice").click());
    expect(container.querySelectorAll(".quiz-answer-editor input[type='radio']")).toHaveLength(4);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("saves two to four answers, rejects a gap before D, and requires a filled correct answer", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const input: QuizInput = {
    title: "Quiz",
    mode: "correct",
    steps: [{ type: "question", question: "Which?", answers: ["A", "B"], correct: 0, seconds: 30 }],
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
    const answer = (index: number) => {
      const field = container.querySelector<HTMLInputElement>(`#quiz-answer-0-${index}`);
      if (!field) throw new Error("Missing answer field");
      return field;
    };
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setValue) throw new Error("Missing input setter");
    const change = async (index: number, value: string) => {
      await act(async () => {
        setValue.call(answer(index), value);
        answer(index).dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    const submit = async () => {
      const form = container.querySelector("form");
      if (!form) throw new Error("Missing form");
      await act(async () =>
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
      );
    };
    expect([0, 1, 2, 3].map((index) => answer(index).required)).toEqual([true, true, false, false]);
    expect([answer(2).value, answer(3).value]).toEqual(["", ""]);
    await submit();
    expect(api.updateQuiz).toHaveBeenLastCalledWith("quiz", "secret", input);
    vi.mocked(api.updateQuiz).mockClear();
    await change(3, "D");
    await submit();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "Fill in answer C before adding answer D.",
    );
    expect(api.updateQuiz).not.toHaveBeenCalled();
    await change(2, "C");
    await submit();
    expect(api.updateQuiz).toHaveBeenLastCalledWith("quiz", "secret", {
      ...input,
      steps: [{ ...input.steps[0], answers: ["A", "B", "C", "D"] }],
    });
    vi.mocked(api.updateQuiz).mockClear();
    await change(3, "");
    await submit();
    expect(api.updateQuiz).toHaveBeenLastCalledWith("quiz", "secret", {
      ...input,
      steps: [{ ...input.steps[0], answers: ["A", "B", "C"] }],
    });
    const selectC = container.querySelector<HTMLInputElement>(
      'input[aria-label="Mark answer C as correct"]',
    );
    if (!selectC) throw new Error("Missing correct-answer control");
    await act(async () => selectC.click());
    await change(2, " ");
    vi.mocked(api.updateQuiz).mockClear();
    await submit();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "Choose a filled-in answer as the correct answer.",
    );
    expect(api.updateQuiz).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("previews and saves the configured fragment with its question", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const clip = { url: "https://youtu.be/abcdefghijk", start: 20, duration: 8 };
  const input: QuizInput = {
    title: "Quiz",
    mode: "correct",
    steps: [
      {
        type: "question",
        question: "Which?",
        answers: ["A", "B", "C", "D"],
        correct: 0,
        seconds: 30,
        clip,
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
    const frame = container.querySelector("iframe");
    if (!frame) throw new Error("Missing preview");
    const url = new URL(frame.src);
    expect(url.searchParams.get("start")).toBe("20");
    expect(url.searchParams.get("end")).toBe("28");
    expect(url.searchParams.get("autoplay")).toBe("0");
    const start = container.querySelector<HTMLInputElement>('input[type="number"][max="10000000"]');
    if (!start) throw new Error("Missing start time");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!setValue) throw new Error("Missing input setter");
    await act(async () => {
      setValue.call(start, "25");
      start.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const updatedFrame = container.querySelector("iframe");
    if (!updatedFrame) throw new Error("Missing updated preview");
    const updatedUrl = new URL(updatedFrame.src);
    expect(updatedUrl.searchParams.get("start")).toBe("25");
    expect(updatedUrl.searchParams.get("end")).toBe("33");
    const form = container.querySelector("form");
    if (!form) throw new Error("Missing form");
    await act(async () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(api.updateQuiz).toHaveBeenCalledWith("quiz", "secret", {
      ...input,
      steps: [{ ...input.steps[0], clip: { ...clip, start: 25 } }],
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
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
      button.textContent?.includes("Add multiple-choice question"),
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
      button.textContent?.includes("Add multiple-choice question"),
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
