import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, Shuffle, Users } from "lucide-react";
import { cardOptions, winningRules, type Game, type WinRule } from "../../shared/game";
import { api } from "../lib/api";
import { useLanguage, type Text } from "../lib/language";
import { saveGame } from "./home";

function useGame(id: string) {
  return useQuery({ queryKey: ["game", id], queryFn: () => api.game(id), refetchInterval: 10000 });
}
function Loading({ error }: { error: unknown }) {
  const { t } = useLanguage();
  return (
    <div className="container">
      <p role={error ? "alert" : "status"}>
        {error instanceof Error ? error.message : t("Loading…")}
      </p>
    </div>
  );
}
function Header({ game }: { game: Game }) {
  const { t } = useLanguage();
  return (
    <>
      <a href="/" className="back">
        <ArrowLeft size={16} /> {t("Home")}
      </a>
      <h1 className="page-title">{game.title}</h1>
    </>
  );
}
function CopyLink({ path, label }: { path: string; label: string }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setStatus(t("Copied!"));
    } catch {
      setStatus(t("Could not copy the link. Copy it from the address bar."));
    }
  }
  return (
    <div className="copy-link">
      <button type="button" className="secondary" onClick={copy}>
        <Copy size={16} /> {label}
      </button>
      {status && <span role="status">{status}</span>}
    </div>
  );
}
export function GameLanding({ id }: { id: string }) {
  const { t } = useLanguage();
  const query = useGame(id);
  const [number, setNumber] = useState("1");
  if (!query.data) return <Loading error={query.error} />;
  const game = query.data;
  return (
    <div className="container narrow">
      <Header game={game} />
      <div className="panel stack">
        <h2>{t("Open your card")}</h2>
        <a className="primary" href={`/${id}/players`}>
          {t("Choose your name")} <Users size={18} />
        </a>
        <label>
          {t("Enter a card number")}
          <input
            type="number"
            min="1"
            step="1"
            value={number}
            onChange={(event) => setNumber(event.target.value)}
          />
        </label>
        <a className="secondary" href={`/${id}/cards/${number}`}>
          {t("Open card")}
        </a>
      </div>
    </div>
  );
}

export function Players({ id }: { id: string }) {
  const { t } = useLanguage();
  const query = useGame(id);
  if (!query.data) return <Loading error={query.error} />;
  const game = query.data;
  return (
    <div className="container narrow">
      <Header game={game} />
      <div className="panel stack">
        <h2>{t("Choose your name")}</h2>
        {game.names.length === 0 ? (
          <p>{t("This game has no named players yet.")}</p>
        ) : (
          <ul className="player-list">
            {game.names.map((name, index) => (
              <li key={index}>
                <a href={`/${id}/cards/${index + 1}`}>
                  <span>{name}</span>
                  <span>
                    {t("Card")} {index + 1} →
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <a href={`/${id}`} className="back">
          {t("Enter a card number")}
        </a>
      </div>
    </div>
  );
}

export function Card({ id, number }: { id: string; number: string }) {
  const card = Number(number);
  const valid = /^[1-9]\d*$/.test(number) && Number.isSafeInteger(card);
  const query = useGame(id);
  const { t } = useLanguage();
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!valid) return;
    let active = true;
    const beat = () =>
      api
        .heartbeat(id, card)
        .then(() => {
          if (active) setStatus("");
        })
        .catch((failure: unknown) => {
          if (active)
            setStatus(failure instanceof Error ? failure.message : t("Something went wrong"));
        });
    void beat();
    const timer = window.setInterval(beat, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [id, card, valid, t]);
  if (!valid) return <div className="container error">Invalid card number.</div>;
  if (!query.data) return <Loading error={query.error} />;
  return <CardContent game={query.data} number={card} status={status} key={`${id}:${card}`} />;
}

function CardContent({ game, number, status }: { game: Game; number: number; status: string }) {
  const { t } = useLanguage();
  const key = `bingoflamingo.marks.${game.id}.${number}`;
  const [initial] = useState(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (!Array.isArray(saved)) throw new Error("Invalid marks");
      return {
        marks: saved.filter((item): item is number => Number.isInteger(item)),
        failed: false,
      };
    } catch {
      return { marks: [], failed: true };
    }
  });
  const [marks, setMarks] = useState<number[]>(initial.marks);
  const [error, setError] = useState(
    initial.failed ? t("Your browser could not save your marks.") : "",
  );
  const options = cardOptions(game, number);
  function toggle(option: number) {
    const next = marks.includes(option)
      ? marks.filter((item) => item !== option)
      : [...marks, option];
    setMarks(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setError(t("Your browser could not save your marks."));
    }
  }
  return (
    <div className="container card-page">
      <Header game={game} />
      <div className="card-heading">
        <div>
          <p className="eyebrow">
            {t("Card")} #{number}
          </p>
          <h2>{game.names[number - 1] ?? t("Open your card")}</h2>
        </div>
        <img src="/flamingo.png" alt="" />
      </div>
      <p>
        {t("Tap the squares to mark your card.")} {t("Your marks stay on this device.")}
      </p>
      {(status || error) && (
        <p className="error" role="alert">
          {status || error}
        </p>
      )}
      <div
        className="bingo-grid"
        style={{ gridTemplateColumns: `repeat(${game.size}, minmax(0, 1fr))` }}
      >
        {options.map((option) => (
          <button
            type="button"
            key={option}
            className={`square ${marks.includes(option) ? "marked" : ""}`}
            aria-pressed={marks.includes(option)}
            onClick={() => toggle(option)}
          >
            {marks.includes(option) && (
              <Check className="square-check" size={16} aria-hidden="true" />
            )}
            <span>{game.options[option]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Organizer({ id }: { id: string }) {
  const { t } = useLanguage();
  const client = useQueryClient();
  const query = useGame(id);
  const [token] = useState(() => decodeURIComponent(window.location.hash.slice(1)));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const presence = useQuery({
    queryKey: ["presence", id, token],
    queryFn: () => api.presence(id, token),
    enabled: !!token,
    refetchInterval: 5000,
  });
  useEffect(() => {
    if (!token || !query.data) return;
    try {
      saveGame({ id, title: query.data.title, token });
    } catch {
      setError(t("Your browser could not save this game. Bookmark your organizer link."));
    }
  }, [id, token, query.data?.title, t]);
  if (!query.data) return <Loading error={query.error} />;
  const game = query.data;
  async function draw(option: number, drawn: boolean) {
    setBusy(true);
    setError("");
    try {
      client.setQueryData(["game", id], await api.draw(game, token, option, drawn));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Something went wrong"));
      await client.invalidateQueries({ queryKey: ["game", id] });
    } finally {
      setBusy(false);
    }
  }
  async function changeRules(rules: WinRule[]) {
    setBusy(true);
    setError("");
    try {
      client.setQueryData(["game", id], await api.rules(game, token, rules));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Something went wrong"));
      await client.invalidateQueries({ queryKey: ["game", id] });
    } finally {
      setBusy(false);
    }
  }
  function randomDraw() {
    const left = game.options
      .map((_, index) => index)
      .filter((index) => !game.draws.includes(index));
    if (!left.length) return;
    const random = new Uint32Array(1);
    crypto.getRandomValues(random);
    void draw(left[random[0] % left.length], true);
  }
  const online = presence.data?.cards ?? [];
  return (
    <div className="container">
      <Header game={game} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="organizer-grid">
        <section className="stack">
          <div className="panel stack">
            <h2>{t("Your secret organizer link")}</h2>
            <p>{t("Keep this link safe. Anyone with it can control the game.")}</p>
            {token ? (
              <CopyLink path={`/${id}/organize#${token}`} label={t("Copy link")} />
            ) : (
              <p className="error">
                {t("The organizer link is missing. Open your saved secret link.")}
              </p>
            )}
            <CopyLink path={`/${id}/players`} label={t("Share player page")} />
            <p>{t("Share this page so players can pick their name.")}</p>
          </div>
          <div className="panel stack">
            <h2>{t("Winning patterns")}</h2>
            <p>{t("You can change winning patterns at any time.")}</p>
            <div className="choice-row">
              {(
                [
                  ["row", "Row"],
                  ["column", "Column"],
                  ["diagonal", "Diagonal"],
                  ["full", "Full card"],
                ] as [WinRule, Text][]
              ).map(([rule, label]) => {
                const checked = game.rules.includes(rule);
                return (
                  <label className={`choice ${checked ? "selected" : ""}`} key={rule}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={busy || !token || (checked && game.rules.length === 1)}
                      onChange={(event) =>
                        void changeRules(
                          event.target.checked
                            ? [...game.rules, rule]
                            : game.rules.filter((item) => item !== rule),
                        )
                      }
                    />
                    {t(label)}
                  </label>
                );
              })}
            </div>
          </div>
          <div className="panel draw-panel stack">
            <p className="eyebrow">{t("Latest draw")}</p>
            <div className="latest-draw">
              {game.draws.length
                ? game.options[game.draws[game.draws.length - 1]]
                : t("Ready when you are!")}
            </div>
            {game.type !== "youtube" && (
              <button
                className="primary"
                type="button"
                disabled={busy || !token || game.draws.length === game.options.length}
                onClick={randomDraw}
              >
                <Shuffle size={18} />{" "}
                {game.draws.length === game.options.length
                  ? t("All options have been drawn!")
                  : t("Next draw")}
              </button>
            )}
            {game.type === "youtube" && game.playlistId && (
              <>
                <p>
                  {t(
                    "Play the playlist here. Songs are drawn when playback starts; you can adjust draws below.",
                  )}
                </p>
                <YoutubePlayer
                  game={game}
                  onPlay={(index) => {
                    if (!game.draws.includes(index) && !busy) void draw(index, true);
                  }}
                />
              </>
            )}
          </div>
          <div className="panel stack">
            <h2>{t("Draw history")}</h2>
            <p>
              {game.draws.length === 0
                ? t("No draws yet")
                : [...game.draws]
                    .reverse()
                    .map((option) => game.options[option])
                    .join(" · ")}
            </p>
            <h3>{t("Mark or unmark a draw")}</h3>
            <div className="draw-options">
              {game.options.map((option, index) => (
                <button
                  type="button"
                  className={`draw-option ${game.draws.includes(index) ? "selected" : ""}`}
                  aria-pressed={game.draws.includes(index)}
                  key={index}
                  disabled={busy || !token}
                  onClick={() => void draw(index, !game.draws.includes(index))}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        </section>
        <aside className="stack">
          <div className="panel stack">
            <h2>
              <Users size={20} /> {t("Online players")} ({online.length})
            </h2>
            {presence.error && (
              <p role="alert" className="error">
                {presence.error.message}
              </p>
            )}
            {online.length === 0 ? (
              <p>{t("No players online yet.")}</p>
            ) : (
              <ul className="online-list">
                {online.map((number) => {
                  const wins = winningRules(
                    cardOptions(game, number),
                    game.size,
                    game.draws,
                    game.rules,
                  );
                  return (
                    <li key={number}>
                      <span className="online-dot" />
                      <span>{game.names[number - 1] ?? `${t("Card")} ${number}`}</span>
                      {wins.length > 0 && <strong>🎉 {t("Potential bingo!")}</strong>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {game.names.length > 0 && (
            <div className="panel stack">
              <h2>{t("Players")}</h2>
              <ul className="player-list">
                {game.names.map((name, index) => (
                  <li key={index}>
                    <span>
                      {name} · {t("Card")} {index + 1}
                    </span>
                    <CopyLink path={`/${id}/cards/${index + 1}`} label={t("Copy link")} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

type YouTubePlayer = { destroy: () => void; getVideoUrl: () => string };
type YouTubeApi = { Player: new (element: HTMLElement, options: object) => YouTubePlayer };
declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let youtubeReady: Promise<YouTubeApi> | undefined;
function loadYouTube(): Promise<YouTubeApi> {
  if (window.YT) return Promise.resolve(window.YT);
  if (!youtubeReady)
    youtubeReady = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () =>
        window.YT ? resolve(window.YT) : reject(new Error("YouTube player failed to load."));
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () => reject(new Error("YouTube player failed to load."));
      document.head.appendChild(script);
    });
  return youtubeReady;
}
function YoutubePlayer({ game, onPlay }: { game: Game; onPlay: (index: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const callback = useRef(onPlay);
  callback.current = onPlay;
  const videoIds = useRef(game.videoIds);
  videoIds.current = game.videoIds;
  const [error, setError] = useState("");
  useEffect(() => {
    let player: YouTubePlayer | undefined;
    let cancelled = false;
    void loadYouTube()
      .then((youtube) => {
        if (cancelled || !ref.current) return;
        player = new youtube.Player(ref.current, {
          width: "100%",
          height: "250",
          playerVars: {
            listType: "playlist",
            list: game.playlistId,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onStateChange: (event: { data: number; target: YouTubePlayer }) => {
              if (event.data !== 1) return;
              const video = new URL(event.target.getVideoUrl()).searchParams.get("v");
              const index = videoIds.current?.indexOf(video ?? "") ?? -1;
              if (index >= 0) callback.current(index);
            },
          },
        });
      })
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : "YouTube failed to load."),
      );
    return () => {
      cancelled = true;
      player?.destroy();
    };
  }, [game.playlistId]);
  return (
    <>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="youtube-player" ref={ref} />
    </>
  );
}
