import { mkdtemp, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

let handler: typeof import("./handler").handler;
let directory: string;
function event(
  method: string,
  path: string,
  body: unknown,
  token?: string,
): APIGatewayProxyEventV2 {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: `/api${path}`,
    rawQueryString: "",
    headers: token ? { "x-organizer-token": token } : {},
    requestContext: {
      accountId: "test",
      apiId: "test",
      domainName: "test",
      domainPrefix: "test",
      http: { method, path, protocol: "HTTP/1.1", sourceIp: "test", userAgent: "test" },
      requestId: "test",
      routeKey: "$default",
      stage: "$default",
      time: "",
      timeEpoch: 0,
    },
    isBase64Encoded: false,
    body: JSON.stringify(body),
  };
}
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "bingo-reset-test-"));
  vi.stubEnv("BINGO_LOCAL", "1");
  vi.stubEnv("BINGO_LOCAL_DATA", join(directory, "games.json"));
  ({ handler } = await import("./handler"));
});
afterAll(async () => {
  if (directory) {
    await rm(join(directory, "games.json"), { force: true });
    await rmdir(directory);
  }
  vi.unstubAllEnvs();
});

it("persists sections while playing their titles as ordinary slides", async () => {
  const steps = [
    { type: "title", title: "Round one", sectionSize: 1 },
    { type: "question", question: "Which?", answers: ["A", "B"], correct: 0, seconds: 30 },
    { type: "title", title: "Break" },
  ];
  const created = await handler(
    event("POST", "/quizzes", { title: "Sections", mode: "correct", steps }),
  );
  expect(created.statusCode).toBe(201);
  const { id, token } = JSON.parse(created.body ?? "{}");
  const path = `/quizzes/${id}`;
  const host = JSON.parse((await handler(event("GET", path, {}, token))).body ?? "{}");
  expect(host.steps).toEqual(steps);
  expect(
    (await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby", round: 0 }, token)))
      .statusCode,
  ).toBe(200);
  const slide = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
  expect(slide).toMatchObject({ phase: "slide", current: { type: "title", title: "Round one" } });
  expect(
    (await handler(event("POST", `${path}/advance`, { step: 0, phase: "slide", round: 0 }, token)))
      .statusCode,
  ).toBe(200);
  const question = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
  expect(question).toMatchObject({
    phase: "countdown",
    current: { type: "question", question: "Which?" },
  });
});

it("keeps open-answer scores pending until authorized review and reveals accepted answers only afterwards", async () => {
  const clock = vi.spyOn(Date, "now");
  let now = Date.now();
  clock.mockImplementation(() => now);
  try {
    const created = await handler(
      event("POST", "/quizzes", {
        title: "Open quiz",
        mode: "timed",
        steps: [
          {
            type: "question",
            questionType: "open",
            question: "Capital?",
            answers: ["Paris"],
            seconds: 30,
          },
        ],
      }),
    );
    const { id, token } = JSON.parse(created.body ?? "{}");
    const path = `/quizzes/${id}`;
    const joined = await handler(event("POST", `${path}/join`, { name: "Player" }));
    const player = JSON.parse(joined.body ?? "{}");
    const playerEvent = (method: string, suffix: string, body: unknown) => {
      const request = event(method, `${path}${suffix}`, body);
      request.headers["x-player-token"] = player.token;
      return request;
    };
    await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby", round: 0 }, token));
    now += 7000;
    const before = JSON.parse((await handler(playerEvent("GET", "", {}))).body ?? "{}");
    expect(before.current).toMatchObject({ questionType: "open", answerAvailable: true });
    expect(before.current).not.toHaveProperty("answers");
    expect(
      (await handler(playerEvent("POST", "/answer", { choice: "  PARIS ", step: 0, round: 0 })))
        .statusCode,
    ).toBe(200);
    const review = JSON.parse((await handler(playerEvent("GET", "", {}))).body ?? "{}");
    expect(review.phase).toBe("review");
    expect(review.current).not.toHaveProperty("answers");
    expect(review.openAnswers).toEqual([{ text: "  PARIS ", playerIds: [player.id] }]);
    const host = JSON.parse((await handler(event("GET", path, {}, token))).body ?? "{}");
    expect(host.players[0].score).toBe(0);
    const grades = { step: 0, round: 0, grades: [{ text: "  PARIS ", correct: true }] };
    expect((await handler(event("POST", `${path}/grade`, grades))).statusCode).toBe(403);
    const results = await Promise.all([
      handler(event("POST", `${path}/grade`, grades, token)),
      handler(event("POST", `${path}/grade`, grades, token)),
    ]);
    expect(results.map((result) => result.statusCode).sort()).toEqual([200, 409]);
    const pendingReveal = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(pendingReveal.current).not.toHaveProperty("answers");
    expect(pendingReveal.openAnswers[0]).not.toHaveProperty("correct");
    await handler(event("POST", `${path}/advance`, { step: 0, phase: "results", round: 0 }, token));
    const reveal = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(reveal.current.answers).toEqual(["Paris"]);
    expect(reveal.openAnswers[0].correct).toBe(true);
    expect(reveal.players[0].score).toBe(967);
  } finally {
    clock.mockRestore();
  }
});

it("resets a local game once and rejects a concurrent stale reset", async () => {
  const created = await handler(
    event("POST", "/games", {
      title: "Test",
      type: "numbers",
      size: 4,
      options: [],
      names: ["Player"],
      rules: ["column"],
    }),
  );
  const { game, token } = JSON.parse(created.body ?? "{}");
  const path = `/games/${game.id}`;
  const drawn = await handler(
    event("PATCH", `${path}/draws`, { version: 0, option: 1, drawn: true }, token),
  );
  expect(drawn.statusCode).toBe(200);
  const resets = await Promise.all([
    handler(event("PATCH", `${path}/reset`, { version: 1 }, token)),
    handler(event("PATCH", `${path}/reset`, { version: 1 }, token)),
  ]);
  expect(resets.map((result) => result.statusCode).sort()).toEqual([200, 409]);
  const current = await handler(event("GET", path, {}));
  expect(JSON.parse(current.body ?? "{}")).toMatchObject({
    draws: [],
    round: 1,
    version: 2,
    names: ["Player"],
    rules: ["column"],
    options: game.options,
  });
});

it("plays a quiz concurrently without exposing answers before reveal", async () => {
  const clock = vi.spyOn(Date, "now");
  let now = Date.now();
  clock.mockImplementation(() => now);
  try {
    const created = await handler(
      event("POST", "/quizzes", {
        title: "Test quiz",
        mode: "timed",
        steps: [
          {
            type: "question",
            question: "Pick B",
            answers: ["A", "B", "C", "D"],
            correct: 1,
            seconds: 30,
          },
          { type: "scoreboard" },
        ],
      }),
    );
    expect(created.statusCode).toBe(201);
    const { id, token } = JSON.parse(created.body ?? "{}");
    const path = `/quizzes/${id}`;
    const setup = {
      title: "Updated quiz",
      mode: "timed",
      steps: [
        {
          type: "question",
          question: "Pick B",
          answers: ["A", "B", "C", "D"],
          correct: 1,
          seconds: 30,
        },
        { type: "scoreboard" },
      ],
    };
    expect((await handler(event("PUT", `${path}/setup`, setup, "wrong"))).statusCode).toBe(403);
    expect((await handler(event("PUT", `${path}/setup`, setup, token))).statusCode).toBe(200);
    const playerEvent = (method: string, suffix: string, body: unknown, playerToken: string) => {
      const request = event(method, `${path}${suffix}`, body);
      request.headers["x-player-token"] = playerToken;
      return request;
    };
    const joined = await Promise.all([
      handler(event("POST", `${path}/join`, { name: "One" })),
      handler(event("POST", `${path}/join`, { name: "Two" })),
    ]);
    expect(joined.map((result) => result.statusCode)).toEqual([200, 200]);
    const [one, two] = joined.map((result) => JSON.parse(result.body ?? "{}").token);
    expect((await handler(event("POST", `${path}/advance`, {}, "wrong"))).statusCode).toBe(403);
    expect(
      (await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby" }, token)))
        .statusCode,
    ).toBe(200);
    expect(
      (await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby" }, token)))
        .statusCode,
    ).toBe(409);
    expect((await handler(event("PUT", `${path}/setup`, setup, token))).statusCode).toBe(400);
    const countdown = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(countdown.phase).toBe("countdown");
    expect(countdown.current).not.toHaveProperty("correct");
    expect(countdown).not.toHaveProperty("steps");
    expect(
      (await handler(playerEvent("POST", "/answer", { choice: 1, step: 1 }, one))).statusCode,
    ).toBe(409);
    expect(
      (await handler(playerEvent("POST", "/answer", { choice: 1, step: 0 }, one))).statusCode,
    ).toBe(400);
    now += 7000;
    const answers = await Promise.all([
      handler(playerEvent("POST", "/answer", { choice: 1, step: 0 }, one)),
      handler(playerEvent("POST", "/answer", { choice: 0, step: 0 }, two)),
    ]);
    expect(answers.map((result) => result.statusCode)).toEqual([200, 200]);
    const results = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(results).toMatchObject({ phase: "results", distribution: [1, 1, 0, 0] });
    expect(results.current).not.toHaveProperty("correct");
    expect(results.players[0]).not.toHaveProperty("score");
    expect(
      (await handler(playerEvent("POST", "/answer", { choice: 1, step: 0 }, one))).statusCode,
    ).toBe(400);
    expect(
      (await handler(event("POST", `${path}/advance`, { step: 0, phase: "results" }, token)))
        .statusCode,
    ).toBe(200);
    const reveal = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(reveal.current.correct).toBe(1);
    expect(
      reveal.players
        .map((player: { score: number }) => player.score)
        .sort((a: number, b: number) => b - a),
    ).toEqual([967, 0]);
    expect(
      (await handler(event("POST", `${path}/advance`, { step: 0, phase: "reveal" }, token)))
        .statusCode,
    ).toBe(200);
    const scoreboard = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(scoreboard.current.type).toBe("scoreboard");
    expect(scoreboard.scoreboard).toMatchObject({ previous: [], startedAt: now });
    expect(
      scoreboard.scoreboard.current
        .map((player: { score: number }) => player.score)
        .sort((a: number, b: number) => b - a),
    ).toEqual([967, 0]);
    expect(
      (await handler(event("POST", `${path}/reset`, { version: scoreboard.version }))).statusCode,
    ).toBe(403);
    const resets = await Promise.all([
      handler(event("POST", `${path}/reset`, { version: scoreboard.version }, token)),
      handler(event("POST", `${path}/reset`, { version: scoreboard.version }, token)),
    ]);
    expect(resets.map((result) => result.statusCode).sort()).toEqual([200, 409]);
    const reset = JSON.parse((await handler(playerEvent("GET", "", {}, one))).body ?? "{}");
    expect(reset).toMatchObject({ phase: "lobby", step: -1, round: 1, answered: 0 });
    expect(reset.me).toBeDefined();
    expect(reset).not.toHaveProperty("scoreboard");
    const host = JSON.parse((await handler(event("GET", path, {}, token))).body ?? "{}");
    expect(host.players.map((player: { score: number }) => player.score)).toEqual([0, 0]);
    expect(
      (await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby" }, token)))
        .statusCode,
    ).toBe(409);
    expect(
      (
        await handler(
          event("POST", `${path}/advance`, { step: -1, phase: "lobby", round: 1 }, token),
        )
      ).statusCode,
    ).toBe(200);
    now += 7000;
    expect(
      (await handler(playerEvent("POST", "/answer", { choice: 1, step: 0, round: 0 }, one)))
        .statusCode,
    ).toBe(409);
    expect(
      (await handler(playerEvent("POST", "/answer", { choice: 1, step: 0, round: 1 }, one)))
        .statusCode,
    ).toBe(200);
  } finally {
    clock.mockRestore();
  }
});

it("keeps a question's fragment hidden until the quizmaster opens it, then reveals the answer", async () => {
  const clip = { url: "https://youtu.be/abcdefghijk", start: 5, duration: 10 };
  const created = await handler(
    event("POST", "/quizzes", {
      title: "Video quiz",
      mode: "correct",
      steps: [
        {
          type: "question",
          question: "Which?",
          answers: ["A", "B", "C", "D"],
          correct: 1,
          seconds: 5,
          clip,
        },
      ],
    }),
  );
  const { id, token } = JSON.parse(created.body ?? "{}");
  const path = `/quizzes/${id}`;
  expect(
    (await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby" }, token)))
      .statusCode,
  ).toBe(200);
  const countdown = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
  expect(countdown.current).not.toHaveProperty("clip");
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 12000);
  try {
    const results = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(results.phase).toBe("results");
    expect(results.current).not.toHaveProperty("clip");
    expect(
      (await handler(event("POST", `${path}/advance`, { step: 0, phase: "results" }, token)))
        .statusCode,
    ).toBe(200);
    const fragment = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(fragment).toMatchObject({ phase: "clip", current: { clip } });
    expect(fragment.current).not.toHaveProperty("correct");
    expect(
      (await handler(event("POST", `${path}/advance`, { step: 0, phase: "clip" }, token)))
        .statusCode,
    ).toBe(200);
    const reveal = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(reveal).toMatchObject({ phase: "reveal", current: { correct: 1 } });
  } finally {
    clock.mockRestore();
  }
});

it("publishes only the configured answers and rejects an out-of-range choice", async () => {
  const clock = vi.spyOn(Date, "now");
  let now = Date.now();
  clock.mockImplementation(() => now);
  try {
    const created = await handler(
      event("POST", "/quizzes", {
        title: "Two answers",
        mode: "correct",
        steps: [
          { type: "question", question: "Which?", answers: ["A", "B"], correct: 1, seconds: 30 },
        ],
      }),
    );
    expect(created.statusCode).toBe(201);
    const { id, token } = JSON.parse(created.body ?? "{}");
    const path = `/quizzes/${id}`;
    const joined = await handler(event("POST", `${path}/join`, { name: "Player" }));
    const playerToken = JSON.parse(joined.body ?? "{}").token;
    await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby" }, token));
    now += 7000;
    const live = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(live.current.answers).toEqual(["A", "B"]);
    const answer = (choice: number) => {
      const request = event("POST", `${path}/answer`, { choice, step: 0 });
      request.headers["x-player-token"] = playerToken;
      return handler(request);
    };
    expect((await answer(2)).statusCode).toBe(400);
    expect((await answer(1)).statusCode).toBe(200);
    const results = JSON.parse((await handler(event("GET", path, {}))).body ?? "{}");
    expect(results.distribution).toEqual([0, 1]);
  } finally {
    clock.mockRestore();
  }
});

it("accepts a burst of simultaneous player answers without losing scores", async () => {
  const clock = vi.spyOn(Date, "now");
  let now = Date.now();
  clock.mockImplementation(() => now);
  try {
    const created = await handler(
      event("POST", "/quizzes", {
        title: "Crowd",
        mode: "correct",
        steps: [
          {
            type: "question",
            question: "Pick A",
            answers: ["A", "B", "C", "D"],
            correct: 0,
            seconds: 30,
          },
        ],
      }),
    );
    const { id, token } = JSON.parse(created.body ?? "{}");
    const path = `/quizzes/${id}`;
    const players = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        handler(event("POST", `${path}/join`, { name: `Player ${i}` })),
      ),
    );
    expect(players.every((result) => result.statusCode === 200)).toBe(true);
    await handler(event("POST", `${path}/advance`, { step: -1, phase: "lobby" }, token));
    now += 7000;
    const responses = await Promise.all(
      players.map((result) => {
        const request = event("POST", `${path}/answer`, { choice: 0, step: 0 });
        request.headers["x-player-token"] = JSON.parse(result.body ?? "{}").token;
        return handler(request);
      }),
    );
    expect(responses.every((result) => result.statusCode === 200)).toBe(true);
    const result = JSON.parse((await handler(event("GET", path, {}, token))).body ?? "{}");
    expect(result.phase).toBe("results");
    expect(
      result.players.reduce((sum: number, player: { score: number }) => sum + player.score, 0),
    ).toBe(100);
  } finally {
    clock.mockRestore();
  }
});
