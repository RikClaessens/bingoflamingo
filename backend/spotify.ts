import { z } from "zod";
import {
  spotifyIdSchema,
  spotifyTrackSchema,
  spotifyTrackLabel,
  type SpotifyTrack,
} from "../shared/game.ts";

const pageSchema = z.object({
  total: z.number().int().min(0),
  offset: z.number().int().min(0),
  next: z.string().nullable(),
  items: z
    .array(
      z.object({
        is_local: z.boolean().optional(),
        item: z.unknown().optional(),
        track: z.unknown().optional(),
      }),
    )
    .max(50),
});
const itemSchema = z.object({
  type: z.literal("track"),
  id: spotifyIdSchema,
  name: z.string().trim().min(1),
  artists: z.array(z.object({ name: z.string().trim().min(1) })).min(1),
  is_local: z.boolean().optional(),
});
const snapshotSchema = z.object({ snapshot_id: z.string().min(1) });

export async function spotifyPlaylist(
  id: string,
  credentials: { clientId: string; clientSecret: string },
): Promise<SpotifyTrack[]> {
  const signal = AbortSignal.timeout(20000);
  const tokenResponse = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    signal,
  });
  if (!tokenResponse.ok) {
    throw new Error(
      tokenResponse.status === 429
        ? "Spotify is rate limited. Please wait and try again."
        : "Spotify authentication failed. Check the configured client ID and secret.",
    );
  }
  const token = z.object({ access_token: z.string().min(1) }).safeParse(await tokenResponse.json());
  if (!token.success) throw new Error("Spotify returned an invalid access token.");
  const accessToken = token.data.access_token;
  async function get(path: string, parameters: Record<string, string>): Promise<unknown> {
    const url = new URL(`https://api.spotify.com/v1/playlists/${id}${path}`);
    url.search = new URLSearchParams(parameters).toString();
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal,
    });
    if (!response.ok) {
      if (response.status === 429)
        throw new Error("Spotify is rate limited. Please wait and try again.");
      if (response.status === 403)
        throw new Error(
          "Spotify denied access to this playlist. Make it public and check your app's playlist permissions.",
        );
      if (response.status === 404)
        throw new Error("Spotify playlist was not found. Check the URL and make it public.");
      throw new Error(`Spotify playlist import failed (${response.status}).`);
    }
    return response.json();
  }
  async function snapshot() {
    const result = snapshotSchema.safeParse(await get("", { fields: "snapshot_id" }));
    if (!result.success) throw new Error("Spotify returned invalid playlist data.");
    return result.data.snapshot_id;
  }
  const version = await snapshot();
  const entries: SpotifyTrack[] = [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  let offset = 0;
  let more = true;
  let total: number | undefined;
  while (more) {
    const result = pageSchema.safeParse(
      await get("/items", { limit: "50", offset: String(offset), market: "NL" }),
    );
    if (!result.success || result.data.offset !== offset)
      throw new Error("Spotify returned invalid playlist data.");
    const page = result.data;
    if (page.total > 150) throw new Error("Spotify playlists must contain at most 150 songs.");
    if (total !== undefined && page.total !== total)
      throw new Error("The Spotify playlist changed during import. Please import it again.");
    total = page.total;
    for (const entry of page.items) {
      const item = itemSchema.safeParse(entry.item === undefined ? entry.track : entry.item);
      if (!item.success || entry.is_local || item.data.is_local)
        throw new Error(
          "Spotify playlists must contain songs only, without missing tracks, local files or podcasts.",
        );
      const track = spotifyTrackSchema.safeParse({
        id: item.data.id,
        title: item.data.name,
        artists: item.data.artists.map((artist) => artist.name),
      });
      if (!track.success || spotifyTrackLabel(track.data).length > 160)
        throw new Error("Spotify song titles and artists must fit within 160 characters.");
      const label = spotifyTrackLabel(track.data).toLocaleLowerCase();
      if (ids.has(track.data.id) || labels.has(label))
        throw new Error(
          "Spotify playlists must contain unique songs. Remove duplicate tracks or matching titles and artists.",
        );
      ids.add(track.data.id);
      labels.add(label);
      entries.push(track.data);
    }
    offset += page.items.length;
    more = page.next !== null;
    if (offset > 150 || (more && (page.items.length === 0 || offset >= page.total)))
      throw new Error("Spotify returned invalid playlist data.");
  }
  if (offset !== total) throw new Error("Spotify returned invalid playlist data.");
  if (!entries.length) throw new Error("Spotify playlists must contain at least one song.");
  if ((await snapshot()) !== version)
    throw new Error("The Spotify playlist changed during import. Please import it again.");
  return entries;
}
