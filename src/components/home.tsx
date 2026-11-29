import { useState, type FormEvent } from "react";
import { ArrowRight, Music2, Sparkles } from "lucide-react";
import { createGameSchema, minimumOptions, type CreateGame, type WinRule } from "../../shared/game";
import { api } from "../lib/api";
import { useLanguage, type Text } from "../lib/language";

type Saved = { id: string; title: string; token: string };
const key = "bingoflamingo.games";
export function savedGames(): Saved[] {
  const raw = localStorage.getItem(key);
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
export function saveGame(game: Saved) {
  localStorage.setItem(
    key,
    JSON.stringify([game, ...savedGames().filter((saved) => saved.id !== game.id)]),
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
const rules: [WinRule, Text][] = [
  ["row", "Row"],
  ["column", "Column"],
  ["diagonal", "Diagonal"],
  ["full", "Full card"],
];
export function Home() {
  const { t } = useLanguage();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<CreateGame["type"]>("numbers");
  const [size, setSize] = useState<4 | 5 | 6>(4);
  const [selected, setSelected] = useState<WinRule[]>(["row", "column"]);
  const [options, setOptions] = useState("");
  const [names, setNames] = useState("");
  const [url, setUrl] = useState("");
  const [entries, setEntries] = useState<{ title: string; videoId: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved] = useState(() => {
    try {
      return { games: savedGames(), failed: false };
    } catch {
      return { games: [], failed: true };
    }
  });
  const lines = (text: string) =>
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  async function importPlaylist() {
    const id = playlistId(url);
    if (!id) {
      setError(t("Please enter a valid YouTube playlist URL."));
      return;
    }
    setBusy(true);
    setError("");
    setEntries([]);
    try {
      setEntries((await api.youtube(id)).entries);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Something went wrong"));
    } finally {
      setBusy(false);
    }
  }
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const candidate = {
        title,
        type,
        size,
        rules: selected,
        options:
          type === "free"
            ? lines(options)
            : type === "youtube"
              ? entries.map((entry) => entry.title)
              : [],
        names: lines(names),
        ...(type === "youtube"
          ? { playlistId: playlistId(url), videoIds: entries.map((entry) => entry.videoId) }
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
      setError(failure instanceof Error ? failure.message : t("Something went wrong"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container">
      <section className="hero">
        <div>
          <p className="eyebrow">
            <Sparkles size={16} /> BINGOFLAMINGO
          </p>
          <h1>{t("Let's play bingo!")}</h1>
          <p className="hero-sub">{t("A little party in every card.")}</p>
          <a className="primary" href="#create">
            {t("Create a game")} <ArrowRight size={18} />
          </a>
        </div>
        <img src="/flamingo.png" alt="" />
      </section>
      {saved.failed && (
        <p className="error" role="alert">
          {t("Your browser could not save this game. Bookmark your organizer link.")}
        </p>
      )}
      {saved.games.length > 0 && (
        <section className="saved">
          <h2>{t("Your games")}</h2>
          <div className="saved-list">
            {saved.games.map((game) => (
              <a className="saved-game" key={game.id} href={`/${game.id}/organize#${game.token}`}>
                {game.title} <ArrowRight size={18} />
              </a>
            ))}
          </div>
        </section>
      )}
      <section id="create" className="panel create-panel">
        <div className="section-title">
          <span className="badge">✦</span>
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
                  className={`choice ${type === value ? "selected" : ""}`}
                  onClick={() => setType(value)}
                  key={value}
                >
                  {value === "youtube" && <Music2 size={16} />}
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
                  onClick={() => setSize(value)}
                >
                  {value} × {value}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t("Winning patterns")}</legend>
            <div className="choice-row">
              {rules.map(([value, label]) => (
                <label
                  className={`choice ${selected.includes(value) ? "selected" : ""}`}
                  key={value}
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(value)}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? [...selected, value]
                          : selected.filter((item) => item !== value),
                      )
                    }
                  />{" "}
                  {t(label)}
                </label>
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
          {type === "youtube" && (
            <div className="stack">
              <p>
                {t("Make your YouTube playlist public and include enough available videos.")}{" "}
                {t("At least {count} unique options", { count: minimumOptions(size) })}
              </p>
              <label>
                {t("Playlist URL")}
                <input
                  type="url"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setEntries([]);
                  }}
                />
              </label>
              <button type="button" className="secondary" disabled={busy} onClick={importPlaylist}>
                {t("Import playlist")}
              </button>
              {entries.length > 0 && <p>{entries.length} ✓</p>}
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
          <button className="primary" disabled={busy || selected.length === 0}>
            {busy ? t("Creating…") : t("Create my bingo")} <ArrowRight size={18} />
          </button>
        </form>
      </section>
    </div>
  );
}
