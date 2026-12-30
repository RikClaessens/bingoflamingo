import { z } from "zod";

export const sizeSchema = z.union([z.literal(4), z.literal(5), z.literal(6)]);
export const numberCountSchema = z.union([z.literal(50), z.literal(75), z.literal(100)]);
export const winRuleSchema = z.enum([
  "row",
  "column",
  "diagonal",
  "full",
  "row-2",
  "row-3",
  "row-4",
  "row-5",
  "column-2",
  "column-3",
  "column-4",
  "column-5",
  "lines",
  "lines-2",
  "lines-3",
  "lines-4",
  "lines-5",
]);
export type WinRule = z.infer<typeof winRuleSchema>;
export const rulesSchema = z.array(winRuleSchema).min(1).max(17);

export function rulesForSize(size: number): WinRule[] {
  return winRuleSchema.options.filter((rule) => {
    const count = Number(rule.split("-")[1]);
    return !count || count < size;
  });
}

export const spotifyIdSchema = z.string().regex(/^[A-Za-z0-9]{22}$/);
export const spotifyTrackSchema = z.object({
  id: spotifyIdSchema,
  title: z.string().trim().min(1).max(160),
  artists: z.array(z.string().trim().min(1).max(160)).min(1).max(50),
});
export type SpotifyTrack = z.infer<typeof spotifyTrackSchema>;

export function spotifyTrackLabel(track: SpotifyTrack): string {
  return `${track.title} - ${track.artists.join(", ")}`;
}

export function spotifyPlaylistIdFromUrl(input: string): string | undefined {
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.hostname !== "open.spotify.com") return undefined;
    return url.pathname.match(
      /^\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?playlist\/([A-Za-z0-9]{22})\/?$/,
    )?.[1];
  } catch {
    return undefined;
  }
}

export const createGameSchema = z
  .object({
    title: z.string().trim().min(1).max(80),
    type: z.enum(["numbers", "free", "youtube", "spotify"]),
    size: sizeSchema,
    numberCount: numberCountSchema.optional(),
    options: z.array(z.string().trim().min(1).max(160)).max(150),
    rules: rulesSchema,
    names: z.array(z.string().trim().min(1).max(80)).max(100),
    playlistId: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .max(100)
      .optional(),
    videoIds: z
      .array(
        z
          .string()
          .regex(/^[A-Za-z0-9_-]+$/)
          .max(30),
      )
      .max(150)
      .optional(),
    spotifyTracks: z.array(spotifyTrackSchema).max(150).optional(),
  })
  .superRefine((game, context) => {
    if (
      game.type === "numbers" &&
      game.numberCount !== undefined &&
      game.numberCount < minimumOptions(game.size)
    ) {
      context.addIssue({
        code: "custom",
        message: "Choose more numbers for this card size.",
        path: ["numberCount"],
      });
    }
    if (
      new Set(game.rules).size !== game.rules.length ||
      game.rules.some((rule) => !rulesForSize(game.size).includes(rule))
    ) {
      context.addIssue({
        code: "custom",
        message: "Invalid winning patterns for this card size.",
        path: ["rules"],
      });
    }
    if (game.type !== "numbers" && game.options.length < minimumOptions(game.size)) {
      context.addIssue({
        code: "custom",
        message: `At least ${minimumOptions(game.size)} different options are required.`,
        path: ["options"],
      });
    }
    if (
      new Set(game.options.map((option) => option.toLocaleLowerCase())).size !== game.options.length
    ) {
      context.addIssue({ code: "custom", message: "Options must be unique.", path: ["options"] });
    }
    if (
      game.type === "youtube" &&
      (!game.playlistId || game.videoIds?.length !== game.options.length)
    ) {
      context.addIssue({
        code: "custom",
        message: "A YouTube playlist is required.",
        path: ["playlistId"],
      });
    }
    if (
      game.type === "spotify" &&
      (!spotifyIdSchema.safeParse(game.playlistId).success ||
        !game.spotifyTracks ||
        game.spotifyTracks.length !== game.options.length ||
        new Set(game.spotifyTracks.map((track) => track.id)).size !== game.spotifyTracks.length)
    ) {
      context.addIssue({
        code: "custom",
        message: "A Spotify playlist with matching songs is required.",
        path: ["playlistId"],
      });
    }
  });

export type CreateGame = z.infer<typeof createGameSchema>;
export type Game = Omit<CreateGame, "options"> & {
  id: string;
  options: string[];
  draws: number[];
  version: number;
  round?: number;
  cardLayout?: "balanced-music-v1";
  cardGroupSize?: number;
  createdAt: string;
};

export function minimumOptions(size: number): number {
  return Math.ceil(size * size * 1.5);
}

export function numberOptions(size: number, count = minimumOptions(size)): string[] {
  return Array.from({ length: count }, (_, index) => String(index + 1));
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index++) {
    result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  }
  return result >>> 0;
}

function randomGenerator(seed: number) {
  let state = seed || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function shuffle(options: number[], random: () => number) {
  for (let index = options.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1));
    [options[index], options[swap]] = [options[swap], options[index]];
  }
}

function balancedMusicCard(
  game: Pick<Game, "id" | "options" | "size"> & Partial<Pick<Game, "names" | "cardGroupSize">>,
  card: number,
): number[] {
  const count = game.size * game.size;
  const pool = game.options.length;
  const namedCards = game.names?.length ?? 0;
  const groupSize = game.cardGroupSize ?? (namedCards >= 2 ? namedCards : 20);
  const group = Math.floor((card - 1) / groupSize);
  const randomGroup = randomGenerator(hash(`${game.id}:balanced-music:${group}`));
  const ranks = Array.from({ length: groupSize }, (_, index) => index);
  shuffle(ranks, randomGroup);
  const quantile = (ranks[(card - 1) % groupSize] + randomGroup()) / groupSize;

  // Stratify the distribution of the last selected song for independent random cards.
  let last = count;
  for (; last < pool; last++) {
    let probability = 1;
    for (let i = 0; i < count; i++) probability *= (last - i) / (pool - i);
    if (probability >= quantile) break;
  }

  const randomCard = randomGenerator(hash(`${game.id}:balanced-music-card:${card}`));
  const earlier = Array.from({ length: last - 1 }, (_, index) => index);
  shuffle(earlier, randomCard);
  const options = [...earlier.slice(0, count - 1), last - 1];
  shuffle(options, randomCard);
  return options;
}

export function cardOptions(
  game: Pick<Game, "id" | "options" | "size"> &
    Partial<Pick<Game, "names" | "cardLayout" | "cardGroupSize">>,
  card: number,
): number[] {
  if (!Number.isSafeInteger(card) || card < 1) throw new Error("Invalid card number.");
  if (game.options.length < game.size * game.size) throw new Error("Not enough options.");
  if (game.cardLayout === "balanced-music-v1") return balancedMusicCard(game, card);
  let seed = hash(`${game.id}:${card}`) || 1;
  const options = game.options.map((_, index) => index);
  for (let index = options.length - 1; index > 0; index--) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const swap = (seed >>> 0) % (index + 1);
    [options[index], options[swap]] = [options[swap], options[index]];
  }
  return options.slice(0, game.size * game.size);
}

export function winningRules(
  card: number[],
  size: number,
  draws: number[],
  rules: WinRule[],
): WinRule[] {
  const drawn = new Set(draws);
  const marked = (row: number, column: number) => drawn.has(card[row * size + column]);
  return rules.filter((rule) => {
    if (rule === "lines" || rule.startsWith("lines-")) {
      const rows = Array.from({ length: size }, (_, row) =>
        Array.from({ length: size }, (_, column) => marked(row, column)).every(Boolean),
      ).filter(Boolean).length;
      const columns = Array.from({ length: size }, (_, column) =>
        Array.from({ length: size }, (_, row) => marked(row, column)).every(Boolean),
      ).filter(Boolean).length;
      return rows + columns >= Number(rule.split("-")[1] ?? 1);
    }
    if (rule === "row" || rule.startsWith("row-")) {
      return (
        Array.from({ length: size }, (_, row) =>
          Array.from({ length: size }, (_, column) => marked(row, column)).every(Boolean),
        ).filter(Boolean).length >= Number(rule.split("-")[1] ?? 1)
      );
    }
    if (rule === "column" || rule.startsWith("column-")) {
      return (
        Array.from({ length: size }, (_, column) =>
          Array.from({ length: size }, (_, row) => marked(row, column)).every(Boolean),
        ).filter(Boolean).length >= Number(rule.split("-")[1] ?? 1)
      );
    }
    if (rule === "diagonal") {
      return [0, 1].some((direction) =>
        Array.from({ length: size }, (_, row) =>
          marked(row, direction ? size - row - 1 : row),
        ).every(Boolean),
      );
    }
    return card.every((option) => drawn.has(option));
  });
}
