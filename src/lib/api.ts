import type { CreateGame, Game, WinRule, SpotifyTrack } from "../../shared/game";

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
  players: (game: Game, token: string, names: string[]) =>
    request<Game>(`/games/${game.id}/players`, {
      method: "PATCH",
      headers: { "x-organizer-token": token },
      body: body({ version: game.version, names }),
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
