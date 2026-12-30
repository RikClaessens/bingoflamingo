import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, RotateCcw, Shuffle, Users } from "lucide-react";
import { Dialog, Tabs, ToggleGroup } from "radix-ui";
import {
  cardOptions,
  rulesForSize,
  winningRules,
  type Game,
  type WinRule,
} from "../../shared/game";
import { api } from "../lib/api";
import { cardCelebration } from "../lib/card-celebration";
import { cardMarksKey, readCardMarks } from "../lib/card-marks";
import { useLanguage } from "../lib/language";
import { saveGame } from "./home";
import { CopyLink } from "./copy-link";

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
const nextSongHotkey = "ArrowRight";

function MarkNextSong({
  disabled,
  active,
  onMark,
}: {
  disabled: boolean;
  active: boolean;
  onMark: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const formatHotkey = useFormatForDisplay();
  const marking = useRef(false);
  const enabled = !disabled && active;
  async function mark() {
    if (!enabled || marking.current) return;
    marking.current = true;
    try {
      await onMark();
    } finally {
      marking.current = false;
    }
  }
  useHotkey(nextSongHotkey, () => void mark(), {
    enabled,
    requireReset: true,
    ignoreDefaultPrevented: true,
  });
  return (
    <button
      className="primary"
      type="button"
      disabled={disabled}
      aria-keyshortcuts={enabled ? nextSongHotkey : undefined}
      onClick={() => void mark()}
    >
      <Check size={18} aria-hidden="true" /> {t("Mark next song")}{" "}
      <kbd>{formatHotkey(nextSongHotkey)}</kbd>
    </button>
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
        {!game.names.some(Boolean) ? (
          <p>{t("This game has no named players yet.")}</p>
        ) : (
          <ul className="player-choices">
            {game.names.map(
              (name, index) =>
                name && (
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
                ),
            )}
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
          <h2>{game.names[number - 1] || t("Open your card")}</h2>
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
  const [drawFilter, setDrawFilter] = useState("");
  const [tab, setTab] = useState("live");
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
  const music = game.type === "youtube" || game.type === "spotify";
  const nextSong = game.options.findIndex((_, index) => !game.draws.includes(index));
  return (
    <div className="container">
      <Header game={game} />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Tabs.Root value={tab} onValueChange={setTab} className="organizer-tabs">
        <Tabs.List className="organizer-tab-list" aria-label={t("Organizer")}>
          <Tabs.Trigger className="organizer-tab" value="setup">
            {t("Game setup")}
          </Tabs.Trigger>
          <Tabs.Trigger className="organizer-tab" value="live">
            {t("Live game")}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="setup" className="stack">
          <SetupLinks game={game} token={token} />
        </Tabs.Content>
        <Tabs.Content value="live" forceMount className="live-content">
          <div className="organizer-grid live-grid">
            <div className="panel stack win-panel">
              <h2>{t("Winning patterns")}</h2>
              <small>{t("Completed rows and columns count together.")}</small>
              <ToggleGroup.Root
                type="single"
                className="choice-row win-toggles"
                value={game.rules.length === 1 ? game.rules[0] : ""}
                disabled={busy || !token}
                aria-label={t("Winning patterns")}
                onValueChange={(value) => {
                  if (!value) return;
                  const rules = rulesForSize(game.size).filter((rule) => rule === value);
                  void changeRules(rules);
                }}
              >
                {rulesForSize(game.size)
                  .filter(
                    (rule) => rule === "full" || rule === "lines" || rule.startsWith("lines-"),
                  )
                  .sort((a, b) => {
                    const order = (rule: WinRule) =>
                      rule === "full" ? game.size : Number(rule.split("-")[1] ?? 1);
                    return order(a) - order(b);
                  })
                  .map((rule) => (
                    <ToggleGroup.Item
                      className="choice"
                      value={rule}
                      key={rule}
                      disabled={
                        busy || !token || (game.rules.length === 1 && game.rules.includes(rule))
                      }
                    >
                      <RuleLabel rule={rule} />
                    </ToggleGroup.Item>
                  ))}
              </ToggleGroup.Root>
              <small>
                {t("Current patterns")}:{" "}
                {game.rules.map((rule) => (
                  <span key={rule}>
                    <RuleLabel rule={rule} />{" "}
                  </span>
                ))}
              </small>
            </div>
            <div className="panel draw-panel stack">
              <p className="eyebrow">{t("Latest draw")}</p>
              <LatestDraw game={game} />
              {!music && (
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
              {music && game.playlistId && (
                <>
                  <p>
                    {t(
                      "Play your playlist outside the app with shuffle off. Keep its order unchanged, skip removed songs and mark each remaining song when it plays.",
                    )}
                  </p>
                  <a
                    className="secondary"
                    href={
                      game.type === "spotify"
                        ? `https://open.spotify.com/playlist/${game.playlistId}`
                        : `https://www.youtube.com/playlist?list=${encodeURIComponent(game.playlistId)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t(
                      game.type === "spotify"
                        ? "Open playlist on Spotify"
                        : "Open playlist on YouTube",
                    )}
                  </a>
                  <MarkNextSong
                    disabled={busy || !token || nextSong < 0}
                    active={tab === "live" && !resetOpen}
                    onMark={() => draw(nextSong, true)}
                  />
                  {nextSong >= 0 && (
                    <small>
                      {t("Next song")}: {game.options[nextSong]}
                    </small>
                  )}
                </>
              )}
            </div>
            <OnlinePlayers game={game} cards={online} error={presence.error} />
            <div className="panel stack history-panel">
              <h2>{t("Draw history")}</h2>
              {game.draws.length === 0 ? (
                <p>{t("No draws yet")}</p>
              ) : music ? (
                <ol className="music-draw-history" reversed start={game.draws.length}>
                  {[...game.draws].reverse().map((option) => (
                    <li key={option}>{game.options[option]}</li>
                  ))}
                </ol>
              ) : (
                <p>
                  {[...game.draws]
                    .reverse()
                    .map((option) => game.options[option])
                    .join(" · ")}
                </p>
              )}
              <details className="draw-corrections">
                <summary>{t("Draw corrections")}</summary>
                <h3>{t("Mark or unmark a draw")}</h3>
                <input
                  type="search"
                  aria-label={t("Search options")}
                  placeholder={t("Search options")}
                  value={drawFilter}
                  onChange={(event) => setDrawFilter(event.target.value)}
                />
                <div className="draw-options">
                  {game.options.map((option, index) =>
                    option.toLocaleLowerCase().includes(drawFilter.trim().toLocaleLowerCase()) ? (
                      <button
                        type="button"
                        className={`draw-option ${game.draws.includes(index) ? "selected" : ""}`}
                        aria-pressed={game.draws.includes(index)}
                        key={index}
                        disabled={busy || !token}
                        onClick={() => {
                          setDrawFilter("");
                          void draw(index, !game.draws.includes(index));
                        }}
                      >
                        {option}
                      </button>
                    ) : null,
                  )}
                  {!game.options.some((option) =>
                    option.toLocaleLowerCase().includes(drawFilter.trim().toLocaleLowerCase()),
                  ) && <p>{t("No matching options.")}</p>}
                </div>
              </details>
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
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

function RuleLabel({ rule }: { rule: WinRule }) {
  const { t } = useLanguage();
  if (rule === "full") return t("Full card");
  if (rule === "diagonal") return t("Diagonal");
  const count = Number(rule.split("-")[1] ?? 1);
  if (rule === "lines" || rule.startsWith("lines-")) {
    return count === 1 ? t("1 row or column") : t("{count} rows or columns", { count });
  }
  return rule.startsWith("row")
    ? count === 1
      ? t("1 row")
      : t("{count} rows", { count })
    : count === 1
      ? t("1 column")
      : t("{count} columns", { count });
}

function SetupLinks({ game, token }: { game: Game; token: string }) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className="panel stack">
        <h2>{t("Your secret organizer link")}</h2>
        <p>{t("Keep this link safe. Anyone with it can control the game.")}</p>
        {token ? (
          <CopyLink path={`/${game.id}/organize#${token}`} label={t("Copy link")} />
        ) : (
          <p className="error">
            {t("The organizer link is missing. Open your saved secret link.")}
          </p>
        )}
        <CopyLink path={`/${game.id}/players`} label={t("Share player page")} />
        <p>{t("Share this page so players can pick their name.")}</p>
        <a className="secondary" href={`/${game.id}`}>
          {t("Enter a card number")}
        </a>
      </div>
      <div className="panel stack">
        <h2>{t("Card links")}</h2>
        {editing ? (
          <PlayerEditor game={game} token={token} onClose={() => setEditing(false)} />
        ) : (
          <button
            type="button"
            className="secondary"
            disabled={!token}
            onClick={() => setEditing(true)}
          >
            {t("Edit players")}
          </button>
        )}
        {!game.names.some(Boolean) ? (
          <p>{t("This game has no named players yet.")}</p>
        ) : (
          <ul className="player-list">
            {game.names.map(
              (name, index) =>
                name && (
                  <li key={index}>
                    <a href={`/${game.id}/cards/${index + 1}`}>
                      {name} · {t("Card")} {index + 1}
                    </a>
                    <CopyLink path={`/${game.id}/cards/${index + 1}`} label={t("Copy link")} />
                  </li>
                ),
            )}
          </ul>
        )}
      </div>
    </>
  );
}

function PlayerEditor({
  game,
  token,
  onClose,
}: {
  game: Game;
  token: string;
  onClose: () => void;
}) {
  const { t, errorMessage } = useLanguage();
  const client = useQueryClient();
  const [original] = useState(game);
  const [names, setNames] = useState(game.names);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const updated = await api.players(original, token, names);
      await client.cancelQueries({ queryKey: ["game", game.id] });
      client.setQueryData(["game", game.id], updated);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
      await client.invalidateQueries({ queryKey: ["game", game.id] });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack" onSubmit={(event) => void save(event)}>
      <p>
        {t(
          "Names stay linked to their card numbers. Clear a name to remove it; card links and marks remain valid.",
        )}
      </p>
      {names.map((name, index) => (
        <label key={index}>
          {t("Card {number} player", { number: index + 1 })}
          <input
            maxLength={80}
            value={name}
            disabled={busy}
            onChange={(event) =>
              setNames((current) =>
                current.map((value, i) => (i === index ? event.target.value : value)),
              )
            }
          />
        </label>
      ))}
      <button
        type="button"
        className="secondary"
        disabled={busy || names.length >= 100}
        onClick={() => setNames([...names, ""])}
      >
        {t("Add player")}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="choice-row">
        <button type="submit" className="primary" disabled={busy}>
          {t("Save players")}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}

function OnlinePlayers({ game, cards, error }: { game: Game; cards: number[]; error: unknown }) {
  const { t, errorMessage } = useLanguage();
  const players = cards
    .map((number) => {
      const options = cardOptions(game, number);
      return { number, options, wins: winningRules(options, game.size, game.draws, game.rules) };
    })
    .sort((a, b) => Number(b.wins.length > 0) - Number(a.wins.length > 0) || a.number - b.number);
  return (
    <aside className="panel stack live-players">
      <h2>
        <Users size={18} aria-hidden="true" /> {t("Online players")} ({cards.length})
      </h2>
      <small>{t("Draw-based markings, not players' personal marks.")}</small>
      {!!error && (
        <p className="error" role="alert">
          {errorMessage(error)}
        </p>
      )}
      {players.length === 0 ? (
        <p>{t("No players online yet.")}</p>
      ) : (
        <ul className="compact-online-list">
          {players.map(({ number, options, wins }) => (
            <li key={number}>
              <details>
                <summary>
                  <span className="online-dot" aria-hidden="true" />
                  <span className="online-name">
                    {game.names[number - 1] || `${t("Card")} ${number}`}
                  </span>
                  {wins.length > 0 && (
                    <strong className="bingo-status">{t("Potential bingo!")}</strong>
                  )}
                </summary>
                <div className="online-card-details">
                  {wins.length > 0 && (
                    <p className="online-win-rules">
                      {wins.map((rule) => (
                        <span key={rule}>
                          <RuleLabel rule={rule} />
                        </span>
                      ))}
                    </p>
                  )}
                  <div
                    className="mini-card"
                    style={{ gridTemplateColumns: `repeat(${game.size}, minmax(0, 1fr))` }}
                  >
                    {options.map((option) => (
                      <span key={option} className={game.draws.includes(option) ? "drawn" : ""}>
                        {game.options[option]}
                        {game.draws.includes(option) && <Check size={10} aria-label={t("Drawn")} />}
                      </span>
                    ))}
                  </div>
                  <a
                    className="back"
                    href={`/${game.id}/cards/${number}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("View card")}
                  </a>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </aside>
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
    <div className={`latest-draw ${game.type === "numbers" ? "" : "latest-draw-text"}`}>
      <span className={animation ? "draw-reveal" : ""} key={animation}>
        {latest === undefined ? t("Ready when you are!") : game.options[latest]}
      </span>
    </div>
  );
}
