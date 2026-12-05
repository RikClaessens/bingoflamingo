import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  Hash,
  ListMusic,
  Music,
  Music2,
  Sparkles,
  Text,
  Trash2,
} from "lucide-react";
import { AlertDialog } from "radix-ui";
import {
  createGameSchema,
  minimumOptions,
  spotifyPlaylistIdFromUrl,
  spotifyTrackLabel,
  type CreateGame,
  type SpotifyTrack,
} from "../../shared/game";
import { api } from "../lib/api";
import { useLanguage } from "../lib/language";
import { SpotifyLink } from "./spotify-link";

type Saved = { id: string; title: string; token: string };
type ImportedSong = { key: number; label: string } & (
  | { source: "youtube"; videoId: string }
  | { source: "spotify"; track: SpotifyTrack }
);
const key = "bingoflamingo.games";
const quizKey = "bingoflamingo.quizzes";
function readSaved(storageKey: string): Saved[] {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error("Saved games are invalid.");
  return value.filter(
    (item): item is Saved =>
      typeof item === "object" &&
      item !== null &&
      typeof item.id === "string" &&
      typeof item.title === "string" &&
      typeof item.token === "string",
  );
}
export function savedGames(): Saved[] {
  return readSaved(key);
}
export function savedQuizzes(): Saved[] {
  return readSaved(quizKey);
}
export function saveGame(game: Saved) {
  localStorage.setItem(
    key,
    JSON.stringify([game, ...savedGames().filter((saved) => saved.id !== game.id)]),
  );
}
export function saveQuiz(quiz: Saved) {
  localStorage.setItem(
    quizKey,
    JSON.stringify([quiz, ...savedQuizzes().filter((saved) => saved.id !== quiz.id)]),
  );
}
function RecentGame({
  game,
  onRemove,
  quiz = false,
}: {
  game: Saved;
  onRemove: (id: string) => void;
  quiz?: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  function remove() {
    try {
      onRemove(game.id);
      setOpen(false);
    } catch {
      setError(t("Your browser could not remove this game. Please try again."));
    }
  }
  return (
    <div className="saved-game">
      <a href={quiz ? `/q/${game.id}/host#${game.token}` : `/${game.id}/organize#${game.token}`}>
        <span>
          {quiz ? `${t("Quiz")}: ` : ""}
          {game.title}
        </span>{" "}
        <ArrowRight size={18} aria-hidden="true" />
      </a>
      <AlertDialog.Root
        open={open}
        onOpenChange={(value) => {
          setError("");
          setOpen(value);
        }}
      >
        <AlertDialog.Trigger asChild>
          <button
            className="saved-remove"
            type="button"
            aria-label={t("Remove {title} from recent games", { title: game.title })}
          >
            <Trash2 size={17} aria-hidden="true" />
          </button>
        </AlertDialog.Trigger>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="dialog-overlay" />
          <AlertDialog.Content className="dialog stack">
            <AlertDialog.Title asChild>
              <h2>{t("Remove from recent games?")}</h2>
            </AlertDialog.Title>
            <AlertDialog.Description>
              {t(
                "Remove {title} from this device? The game and shared links still work. Keep your organizer link bookmarked if you want to return.",
                { title: game.title },
              )}
            </AlertDialog.Description>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="dialog-actions">
              <AlertDialog.Cancel asChild>
                <button className="secondary" type="button">
                  {t("Cancel")}
                </button>
              </AlertDialog.Cancel>
              <button className="primary" type="button" onClick={remove}>
                {t("Remove from recent games")}
              </button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}
function playlistId(input: string): string | undefined {
  try {
    const url = new URL(input);
    if (
      url.hostname !== "youtube.com" &&
      url.hostname !== "www.youtube.com" &&
      url.hostname !== "m.youtube.com"
    )
      return undefined;
    return url.searchParams.get("list") ?? undefined;
  } catch {
    return undefined;
  }
}
function PlaylistImporting() {
  const { t } = useLanguage();
  return (
    <div className="playlist-importing" role="status">
      <div className="import-party" aria-hidden="true">
        <div className="import-record" />
        <img src="/flamingo.png" alt="" />
        <Music className="import-note import-note-one" size={22} />
        <Music2 className="import-note import-note-two" size={25} />
        <Sparkles className="import-sparkle" size={22} />
      </div>
      <div className="import-copy">
        <strong>{t("Flamingo is gathering your songs!")}</strong>
        <span>{t("Importing your playlist…")}</span>
        <div className="import-beat" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}
export function Home() {
  const { t } = useLanguage();
  const [saved, setSaved] = useState(() => {
    try {
      return { games: savedGames(), quizzes: savedQuizzes(), failed: false };
    } catch {
      return { games: [], quizzes: [], failed: true };
    }
  });
  function removeRecent(id: string) {
    const games = savedGames().filter((game) => game.id !== id);
    localStorage.setItem(key, JSON.stringify(games));
    setSaved((current) => ({ ...current, games, failed: false }));
  }
  function removeRecentQuiz(id: string) {
    const quizzes = savedQuizzes().filter((quiz) => quiz.id !== id);
    localStorage.setItem(quizKey, JSON.stringify(quizzes));
    setSaved((current) => ({ ...current, quizzes, failed: false }));
  }
  return (
    <>
      <section className="hero home-hero">
        <div className="hero-inner">
          <div>
            <h1>{t("Welcome, Quizmaster!")}</h1>
            <p className="hero-sub">
              {t("The flamingo is happy you're here. Which game are you playing today?")}
            </p>
          </div>
          <img src="/flamingo.png" alt="" />
        </div>
      </section>
      <div className="container">
        <div className="home-modes">
          <a className="home-mode home-mode-bingo" href="/bingo/create">
            <div className="home-mode-art bingo-art" aria-hidden="true">
              <span className="bingo-ball bingo-ball-one">7</span>
              <span className="bingo-ball bingo-ball-two">24</span>
              <span className="bingo-ball bingo-ball-three">B</span>
              <span className="bingo-ball bingo-ball-four">42</span>
              <span className="bingo-ball bingo-ball-music">
                <Music2 size={28} />
              </span>
              <span className="bingo-sparkle">✦</span>
            </div>
            <div className="home-mode-copy">
              <h2>{t("Bingo")}</h2>
              <p>{t("Numbers, words or music. Make every card a party.")}</p>
              <span className="home-mode-action">
                {t("Create a bingo")} <ArrowRight size={20} aria-hidden="true" />
              </span>
            </div>
          </a>
          <a className="home-mode home-mode-quiz" href="/quiz/create">
            <div className="home-mode-art quiz-art" aria-hidden="true">
              <span className="quiz-mark quiz-mark-one">?</span>
              <span className="quiz-mark quiz-mark-two">?</span>
              <span className="quiz-buzzer">
                <span />
              </span>
              <span className="quiz-sparkle">✦</span>
            </div>
            <div className="home-mode-copy">
              <h2>{t("Quiz")}</h2>
              <p>{t("Big questions, quick answers and a little friendly competition.")}</p>
              <span className="home-mode-action">
                {t("Create a quiz")} <ArrowRight size={20} aria-hidden="true" />
              </span>
            </div>
          </a>
        </div>
        {saved.failed && (
          <p className="error" role="alert">
            {t("Your browser could not save this game. Bookmark your organizer link.")}
          </p>
        )}
        {(saved.games.length > 0 || saved.quizzes.length > 0) && (
          <section className="saved">
            <h2>{t("Your games")}</h2>
            <div className="saved-list">
              {saved.games.map((game) => (
                <RecentGame game={game} key={game.id} onRemove={removeRecent} />
              ))}
              {saved.quizzes.map((quiz) => (
                <RecentGame game={quiz} key={quiz.id} quiz onRemove={removeRecentQuiz} />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

export function BingoCreate() {
  const { t, errorMessage } = useLanguage();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<CreateGame["type"]>("numbers");
  const [size, setSize] = useState<4 | 5 | 6>(4);
  const [options, setOptions] = useState("");
  const [names, setNames] = useState("");
  const [url, setUrl] = useState("");
  const [songs, setSongs] = useState<ImportedSong[] | null>(null);
  const [error, setError] = useState("");
  const [importing, setImporting] = useState(false);
  const [creating, setCreating] = useState(false);
  const busy = importing || creating;
  const lines = (text: string) =>
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  const music = type === "youtube" || type === "spotify";
  const spotifyId = spotifyPlaylistIdFromUrl(url);
  const importedOptions = songs?.map((song) => song.label) ?? [];
  const normalizedOptions = importedOptions.map((option) => option.trim().toLocaleLowerCase());
  const songError =
    songs === null
      ? ""
      : normalizedOptions.some((option) => !option)
        ? t("Song labels cannot be empty.")
        : new Set(normalizedOptions).size !== normalizedOptions.length
          ? t("Song labels must be unique.")
          : songs.length < minimumOptions(size)
            ? t("At least {count} unique options", { count: minimumOptions(size) })
            : "";
  function changeType(next: CreateGame["type"]) {
    if (next === type) return;
    setType(next);
    setUrl("");
    setSongs(null);
    setError("");
  }
  async function importPlaylist() {
    const spotifyId = spotifyPlaylistIdFromUrl(url);
    const id = spotifyId ?? playlistId(url);
    if (!id) {
      setError(t("Please enter a valid YouTube or Spotify playlist URL."));
      return;
    }
    setImporting(true);
    setError("");
    setSongs(null);
    try {
      if (spotifyId) {
        const { entries } = await api.spotify(id);
        setSongs(
          entries.map((track, key) => ({
            source: "spotify",
            key,
            label: spotifyTrackLabel(track),
            track,
          })),
        );
        setType("spotify");
      } else {
        const { entries } = await api.youtube(id);
        setSongs(
          entries.map((entry, key) => ({
            source: "youtube",
            key,
            label: entry.title,
            videoId: entry.videoId,
          })),
        );
        setType("youtube");
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setImporting(false);
    }
  }
  async function create(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      const candidate = {
        title,
        type,
        size,
        rules: ["lines"],
        options: type === "free" ? lines(options) : music ? importedOptions : [],
        names: lines(names),
        ...(type === "youtube"
          ? {
              playlistId: playlistId(url),
              videoIds: songs?.flatMap((song) => (song.source === "youtube" ? [song.videoId] : [])),
            }
          : type === "spotify"
            ? {
                playlistId: spotifyId,
                spotifyTracks: songs?.flatMap((song) =>
                  song.source === "spotify" ? [song.track] : [],
                ),
              }
            : {}),
      };
      const input = createGameSchema.parse(candidate);
      const result = await api.create(input);
      const link = `/${result.game.id}/organize#${result.token}`;
      try {
        saveGame({ id: result.game.id, title: result.game.title, token: result.token });
      } catch {
        alert(t("Your browser could not save this game. Bookmark your organizer link."));
      }
      window.location.assign(link);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setCreating(false);
    }
  }
  return (
    <div className="container">
      <section id="create" className="panel create-panel">
        <div className="section-title">
          <span className="badge" aria-hidden="true">
            <span>✦</span>
          </span>
          <div>
            <h2>{t("Create a game")}</h2>
            <p>{t("A little party in every card.")}</p>
          </div>
        </div>
        <form className="stack" onSubmit={create}>
          <label>
            {t("Game name")}
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={80}
              required
            />
          </label>
          <fieldset>
            <legend>{t("Game type")}</legend>
            <div className="choice-row">
              {(
                [
                  ["numbers", "Numbers"],
                  ["free", "Your own words"],
                  ["youtube", "Music bingo"],
                ] as const
              ).map(([value, label]) => (
                <button
                  type="button"
                  className={`choice ${(value === "youtube" ? music : type === value) ? "selected" : ""}`}
                  aria-pressed={value === "youtube" ? music : type === value}
                  disabled={busy}
                  onClick={() => changeType(value === "youtube" && music ? type : value)}
                  key={value}
                >
                  {value === "numbers" && <Hash size={16} aria-hidden="true" />}
                  {value === "free" && <Text size={16} aria-hidden="true" />}
                  {value === "youtube" && <Music2 size={16} aria-hidden="true" />}
                  {t(label)}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t("Card size")}</legend>
            <div className="choice-row">
              {([4, 5, 6] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={`choice ${size === value ? "selected" : ""}`}
                  aria-pressed={size === value}
                  onClick={() => setSize(value)}
                >
                  {value} × {value}
                </button>
              ))}
            </div>
          </fieldset>
          {type === "free" && (
            <label>
              {t("Options, one per line")}{" "}
              <small>{t("At least {count} unique options", { count: minimumOptions(size) })}</small>
              <textarea
                rows={7}
                value={options}
                onChange={(event) => setOptions(event.target.value)}
              />
            </label>
          )}
          {music && (
            <div className="stack">
              <p>
                {t(
                  "Paste a public YouTube or Spotify playlist URL. Use unique songs, keep the order unchanged, and play outside the app with shuffle off.",
                )}{" "}
                {t("At least {count} unique options", { count: minimumOptions(size) })}
              </p>
              <label>
                {t("Playlist URL")}
                <input
                  type="url"
                  value={url}
                  disabled={busy}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setSongs(null);
                  }}
                />
              </label>
              <button
                type="button"
                className="secondary import-button"
                disabled={busy}
                onClick={importPlaylist}
              >
                <Download size={18} aria-hidden="true" />
                {importing ? t("Importing…") : t("Import playlist")}
              </button>
              {importing && <PlaylistImporting />}
              {songs !== null && (
                <>
                  <p className="import-success" role="status">
                    <span className="import-success-icon" aria-hidden="true">
                      <Check size={18} strokeWidth={3} />
                    </span>
                    {t("{count} songs ready in playlist order.", {
                      count: importedOptions.length,
                    })}
                  </p>
                  {type === "spotify" && spotifyId && <SpotifyLink playlistId={spotifyId} />}
                  <p className="import-edit-help">
                    {t(
                      "Edit or remove songs below. Skip removed songs when playing your playlist.",
                    )}
                  </p>
                  <details className="imported-songs">
                    <summary>
                      <span className="imported-songs-heading">
                        <ListMusic size={19} aria-hidden="true" />
                        {t("Imported songs")}
                      </span>
                      <span className="imported-songs-count" aria-hidden="true">
                        {importedOptions.length}
                      </span>
                      <ChevronDown
                        className="imported-songs-chevron"
                        size={19}
                        aria-hidden="true"
                      />
                    </summary>
                    <ol className="playlist-preview">
                      {songs.map((song, index) => (
                        <li key={song.key}>
                          <div className="playlist-song">
                            <input
                              aria-label={t("Song {count} label", { count: index + 1 })}
                              value={song.label}
                              maxLength={160}
                              disabled={busy}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") event.preventDefault();
                              }}
                              onChange={(event) => {
                                const label = event.target.value;
                                setSongs(
                                  (current) =>
                                    current?.map((item) =>
                                      item.key === song.key ? { ...item, label } : item,
                                    ) ?? null,
                                );
                              }}
                            />
                            <button
                              className="playlist-song-remove"
                              type="button"
                              disabled={busy}
                              aria-label={t("Remove song {count}", { count: index + 1 })}
                              onClick={(event) => {
                                const row = event.currentTarget.closest("li");
                                const adjacent =
                                  row?.nextElementSibling ?? row?.previousElementSibling;
                                const target =
                                  adjacent?.querySelector<HTMLInputElement>("input") ??
                                  row?.closest("details")?.querySelector<HTMLElement>("summary");
                                target?.focus({ preventScroll: true });
                                setSongs(
                                  (current) =>
                                    current?.filter((item) => item.key !== song.key) ?? null,
                                );
                              }}
                            >
                              <Trash2 size={17} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </details>
                  {songError && (
                    <p className="error" role="status">
                      {songError}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
          <label>
            {t("Player names, one per line (optional)")}
            <textarea rows={4} value={names} onChange={(event) => setNames(event.target.value)} />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || (music && !!songError)}>
            {creating ? t("Creating…") : t("Create my bingo")} <ArrowRight size={18} />
          </button>
        </form>
      </section>
    </div>
  );
}
