import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { answersStart, type OrganizerQuiz, type PublicQuiz } from "../../shared/quiz";

export function useQuizLive(
  id: string,
  role: "host",
  token: string,
): {
  quiz: OrganizerQuiz | undefined;
  error: string;
  connected: boolean;
  refresh: () => Promise<void>;
};
export function useQuizLive(
  id: string,
  role: "player" | "screen",
  token: string,
): {
  quiz: PublicQuiz | undefined;
  error: string;
  connected: boolean;
  refresh: () => Promise<void>;
};
export function useQuizLive(id: string, role: "host" | "player" | "screen", token: string) {
  const [quiz, setQuiz] = useState<PublicQuiz | OrganizerQuiz>();
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const version = useRef(-1);
  const identity = useRef(`${id}:${role}:${token}`);
  const currentIdentity = `${id}:${role}:${token}`;
  if (identity.current !== currentIdentity) {
    identity.current = currentIdentity;
    version.current = -1;
  }
  const refresh = useCallback(async () => {
    try {
      const value =
        role === "host" ? await api.hostQuiz(id, token) : await api.quiz(id, token || undefined);
      if (identity.current !== currentIdentity) return;
      if (value.version >= version.current) {
        version.current = value.version;
        setQuiz(value);
        setError("");
      }
    } catch (failure) {
      if (identity.current === currentIdentity)
        setError(failure instanceof Error ? failure.message : "The request failed.");
    }
  }, [id, role, token, currentIdentity]);

  useEffect(() => {
    version.current = -1;
    setQuiz(undefined);
    if (role === "host" && !token) return;
    let active = true;
    let socket: WebSocket | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let update: ReturnType<typeof setTimeout> | undefined;
    let acknowledgement: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    void refresh();
    const poll = setInterval(() => void refresh(), 3000);
    const heartbeat =
      role === "player" && token
        ? setInterval(() => {
            void api.quizHeartbeat(id, token).catch((failure: unknown) => {
              if (active)
                setError(failure instanceof Error ? failure.message : "Heartbeat failed.");
            });
          }, 10000)
        : undefined;
    async function connect() {
      try {
        const config = await api.quizConfig();
        if (!active) return;
        const url =
          config.websocketUrl ??
          `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/socket`;
        const client = new WebSocket(url);
        socket = client;
        client.onopen = () => {
          if (!active) return;
          client.send(JSON.stringify({ action: "subscribe", id }));
          acknowledgement = setTimeout(() => client.close(), 5000);
        };
        client.onmessage = (event) => {
          let message: unknown;
          try {
            message = JSON.parse(String(event.data));
          } catch (failure) {
            console.error("Invalid quiz notification", failure);
            client.close();
            return;
          }
          if (typeof message !== "object" || message === null || !("type" in message)) {
            console.error("Invalid quiz notification");
            client.close();
            return;
          }
          if (message.type === "subscribed") {
            if (acknowledgement) clearTimeout(acknowledgement);
            delay = 1000;
            setConnected(true);
            void refresh();
            return;
          }
          if (message.type !== "changed") return;
          if (!update)
            update = setTimeout(
              () => {
                update = undefined;
                void refresh();
              },
              150 + Math.random() * 150,
            );
        };
        client.onerror = () => client.close();
        client.onclose = () => {
          if (acknowledgement) clearTimeout(acknowledgement);
          if (!active) return;
          setConnected(false);
          reconnect = setTimeout(() => void connect(), delay);
          delay = Math.min(delay * 2, 15000);
        };
      } catch {
        if (active) {
          setConnected(false);
          reconnect = setTimeout(() => void connect(), delay);
          delay = Math.min(delay * 2, 15000);
        }
      }
    }
    void connect();
    return () => {
      active = false;
      clearInterval(poll);
      if (heartbeat) clearInterval(heartbeat);
      if (reconnect) clearTimeout(reconnect);
      if (update) clearTimeout(update);
      if (acknowledgement) clearTimeout(acknowledgement);
      socket?.close();
    };
  }, [id, role, token, refresh]);

  useEffect(() => {
    if (!quiz?.startsAt || (quiz.phase !== "countdown" && quiz.phase !== "question")) return;
    const question = "steps" in quiz ? quiz.steps[quiz.step] : quiz.current;
    if (question?.type !== "question") return;
    const start = answersStart(quiz);
    const target =
      quiz.phase === "countdown"
        ? quiz.startsAt
        : start === null
          ? undefined
          : quiz.serverNow < start
            ? start
            : start + question.seconds * 1000;
    if (target === undefined) return;
    const timeout = setTimeout(() => void refresh(), Math.max(0, target - quiz.serverNow) + 80);
    return () => clearTimeout(timeout);
  }, [quiz, refresh]);
  return { quiz, error, connected, refresh };
}
