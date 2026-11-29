import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Copy, RotateCcw, Shuffle, Users } from "lucide-react";
import { Dialog } from "radix-ui";
import { cardOptions, winningRules, type Game, type WinRule } from "../../shared/game";
import { api } from "../lib/api";
import { cardCelebration } from "../lib/card-celebration";
import { cardMarksKey, readCardMarks } from "../lib/card-marks";
import { useLanguage, type Text } from "../lib/language";
import { saveGame } from "./home";

function useGame(id: string) {
  return useQuery({ queryKey: ["game", id], queryFn: () => api.game(id), refetchInterval: 10000 });
}
function Loading({ error }: { error: unknown }) {
  const { t, errorMessage } = useLanguage();
  return (
    <div className="container">
      <p role={error ? "alert" : "status"}>{error ? errorMessage(error) : t("Loading…")}</p>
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
      <div className="panel stack player-picker">
        <div className="player-picker-heading">
          <span className="player-picker-icon">
            <Users size={24} aria-hidden="true" />
          </span>
          <div>
            <h2>{t("Choose your name")}</h2>
            <p>{t("Find your name and tap to open your card.")}</p>
          </div>
        </div>
        {game.names.length === 0 ? (
          <p>{t("This game has no named players yet.")}</p>
        ) : (
          <ul className="player-choices">
            {game.names.map((name, index) => (
              <li key={index}>
                <a href={`/${id}/cards/${index + 1}`}>
                  <span className="player-avatar" aria-hidden="true">
                    {Array.from(name)[0]?.toLocaleUpperCase()}
                  </span>
                  <span className="player-choice-name">{name}</span>
                  <span className="player-card-number">
                    {t("Card")} {index + 1} →
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <a href={`/${id}`} className="secondary">
          {t("Enter a card number")} <ArrowRight size={16} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

export function Card({ id, number }: { id: string; number: string }) {
  const card = Number(number);
  const valid = /^[1-9]\d*$/.test(number) && Number.isSafeInteger(card);
  const query = useGame(id);
  const { t, errorMessage } = useLanguage();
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
          if (active) setStatus(errorMessage(failure));
        });
    void beat();
    const timer = window.setInterval(beat, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [id, card, valid, errorMessage]);
  if (!valid) return <div className="container error">{t("Invalid card number.")}</div>;
  if (!query.data) return <Loading error={query.error} />;
  return (
    <CardContent
      game={query.data}
      number={card}
      status={status}
      key={`${id}:${card}:${query.data.round ?? 0}`}
    />
  );
}

function CardContent({ game, number, status }: { game: Game; number: number; status: string }) {
  const { t } = useLanguage();
  const round = game.round ?? 0;
  const key = cardMarksKey(game.id, number, round);
  const [initial] = useState(() => {
    try {
      return {
        marks: readCardMarks(localStorage.getItem(key), round),
        failed: false,
      };
    } catch {
      return { marks: [], failed: true };
    }
  });
  const [marks, setMarks] = useState<number[]>(initial.marks);
  const [markEffect, setMarkEffect] = useState<{ option: number; id: number } | null>(null);
  const [error, setError] = useState(
    initial.failed ? t("Your browser could not save your marks.") : "",
  );
  const [celebration, setCelebration] = useState<
    (NonNullable<ReturnType<typeof cardCelebration>> & { id: number }) | null
  >(null);
  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(() => setCelebration(null), 1200);
    return () => window.clearTimeout(timer);
  }, [celebration]);
  const options = cardOptions(game, number);
  function toggle(option: number) {
    const removing = marks.includes(option);
    const next = removing ? marks.filter((item) => item !== option) : [...marks, option];
    setMarks(next);
    if (removing) {
      setMarkEffect(null);
      if (celebration?.options.includes(option)) setCelebration(null);
    } else {
      setMarkEffect((previous) => ({ option, id: (previous?.id ?? 0) + 1 }));
      const completed = cardCelebration(options, game.size, next, option);
      if (completed) {
        setCelebration((previous) => ({ ...completed, id: (previous?.id ?? 0) + 1 }));
      }
    }
    try {
      localStorage.setItem(key, JSON.stringify({ round, marks: next }));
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
      <p className="sr-only" role="status">
        {celebration &&
          t(
            celebration.kind === "full"
              ? "Full card complete!"
              : celebration.kind === "both"
                ? "Row and column complete!"
                : celebration.kind === "row"
                  ? "Row complete!"
                  : "Column complete!",
          )}
      </p>
      <div
        className="bingo-grid"
        style={{ gridTemplateColumns: `repeat(${game.size}, minmax(0, 1fr))` }}
      >
        {options.map((option) => (
          <button
            type="button"
            key={option}
            className={`square ${game.type === "numbers" ? "square-number" : ""} ${marks.includes(option) ? "marked" : ""}`}
            aria-pressed={marks.includes(option)}
            onClick={() => toggle(option)}
          >
            {marks.includes(option) && (
              <Check className="square-check" size={16} aria-hidden="true" />
            )}
            <span
              className={markEffect?.option === option ? "square-label-pop" : undefined}
              key={markEffect?.option === option ? `label-${markEffect.id}` : "label"}
            >
              {game.options[option]}
            </span>
            {markEffect?.option === option && (
              <span
                className="square-mark-effect"
                key={`mark-${markEffect.id}`}
                aria-hidden="true"
                onAnimationEnd={(event) => {
                  if (event.target === event.currentTarget) setMarkEffect(null);
                }}
              />
            )}
            {celebration?.options.includes(option) && (
              <span
                className="square-celebration"
                key={`celebration-${celebration.id}`}
                aria-hidden="true"
              />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Organizer({ id }: { id: string }) {
  const { t, errorMessage } = useLanguage();
  const client = useQueryClient();
  const query = useGame(id);
  const [token] = useState(() => decodeURIComponent(window.location.hash.slice(1)));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetError, setResetError] = useState("");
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
      setError(errorMessage(failure));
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
      setError(errorMessage(failure));
      await client.invalidateQueries({ queryKey: ["game", id] });
    } finally {
      setBusy(false);
    }
  }
  async function resetGame() {
    setBusy(true);
    setResetError("");
    try {
      const updated = await api.reset(game, token);
      await client.cancelQueries({ queryKey: ["game", id] });
      client.setQueryData(["game", id], updated);
      setResetOpen(false);
    } catch (failure) {
      setResetError(errorMessage(failure));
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
            <LatestDraw game={game} />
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
                  key={game.round ?? 0}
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
            <Dialog.Root
              open={resetOpen}
              onOpenChange={(open) => {
                if (!open) setResetError("");
                setResetOpen(open);
              }}
            >
              <Dialog.Trigger asChild>
                <button className="secondary" type="button" disabled={busy || !token}>
                  <RotateCcw size={17} aria-hidden="true" /> {t("Reset game")}
                </button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content
                  className="dialog stack"
                  onEscapeKeyDown={(event) => {
                    if (busy) event.preventDefault();
                  }}
                  onInteractOutside={(event) => {
                    if (busy) event.preventDefault();
                  }}
                >
                  <Dialog.Title asChild>
                    <h2>{t("Reset game?")}</h2>
                  </Dialog.Title>
                  <Dialog.Description>
                    {t(
                      "This clears all draws and player marks for a fresh round. Cards, players, links and winning patterns stay the same. Player cards update on refresh or reconnection.",
                    )}
                  </Dialog.Description>
                  {resetError && (
                    <p className="error" role="alert">
                      {resetError}
                    </p>
                  )}
                  <div className="dialog-actions">
                    <Dialog.Close asChild>
                      <button className="secondary" type="button" disabled={busy}>
                        {t("Cancel")}
                      </button>
                    </Dialog.Close>
                    <button className="primary" type="button" disabled={busy} onClick={resetGame}>
                      {t("Reset game")}
                    </button>
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        </section>
        <aside className="stack">
          <div className="panel stack">
            <h2>
              <Users size={20} /> {t("Online players")} ({online.length})
            </h2>
            {presence.error && (
              <p role="alert" className="error">
                {errorMessage(presence.error)}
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

function LatestDraw({ game }: { game: Game }) {
  const { t } = useLanguage();
  const previous = useRef(game.draws);
  const [animation, setAnimation] = useState(0);
  const latest = game.draws.at(-1);
  useEffect(() => {
    if (latest !== undefined && !previous.current.includes(latest)) {
      setAnimation((value) => value + 1);
    }
    previous.current = game.draws;
  }, [game.draws, latest]);
  return (
    <div className="latest-draw">
      <span className={animation ? "draw-reveal" : ""} key={animation}>
        {latest === undefined ? t("Ready when you are!") : game.options[latest]}
      </span>
    </div>
  );
}

function YoutubePlayer({ game, onPlay }: { game: Game; onPlay: (index: number) => void }) {
  const { t } = useLanguage();
  const ref = useRef<HTMLIFrameElement>(null);
  const callback = useRef(onPlay);
  callback.current = onPlay;
  const videoIds = useRef(game.videoIds);
  videoIds.current = game.videoIds;
  const [error, setError] = useState("");
  useEffect(() => {
    function receive(event: MessageEvent<unknown>) {
      if (event.source !== ref.current?.contentWindow || event.origin !== "null") return;
      if (typeof event.data !== "object" || event.data === null || !("type" in event.data)) return;
      if (event.data.type === "youtube-error") setError(t("YouTube player failed to load."));
      if (
        event.data.type === "youtube-playing" &&
        "videoId" in event.data &&
        typeof event.data.videoId === "string"
      ) {
        const index = videoIds.current?.indexOf(event.data.videoId) ?? -1;
        if (index >= 0) callback.current(index);
      }
    }
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
    };
  }, [t]);
  return (
    <>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <iframe
        ref={ref}
        className="youtube-player"
        title={t("YouTube playlist")}
        src={`/player/youtube.html#${game.playlistId}`}
        sandbox="allow-scripts allow-presentation"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      />
    </>
  );
}
