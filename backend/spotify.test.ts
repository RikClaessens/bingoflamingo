import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { spotifyPlaylist } from "./spotify";

const id = "3cEYpjA9oz9GiPac4AsH4n";
const credentials = { clientId: "test-client", clientSecret: "test-secret" };
const fetchMock = vi.fn<typeof fetch>();
let items: { item: unknown }[];
let total: number;
let snapshots: string[];
let status: number;

beforeEach(() => {
  items = Array.from({ length: 52 }, (_, index) => ({
    item: {
      type: "track",
      id: String(index).padStart(22, "0"),
      name: `Song ${index + 1}`,
      artists: [{ name: "First artist" }, { name: "Second artist" }],
    },
  }));
  total = items.length;
  snapshots = ["unchanged", "unchanged"];
  status = 200;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.hostname === "accounts.spotify.com")
      return Response.json({ access_token: "test-access-token" });
    if (!url.pathname.endsWith("/items")) return Response.json({ snapshot_id: snapshots.shift() });
    if (status !== 200) return Response.json({ error: { status } }, { status });
    const offset = Number(url.searchParams.get("offset"));
    return Response.json({
      total,
      offset,
      next:
        offset + 50 < total ? `https://api.spotify.com/v1/playlists/${id}/items?offset=50` : null,
      items: items.slice(offset, offset + 50),
    });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

it("preserves playlist order across pages and includes every artist", async () => {
  const entries = await spotifyPlaylist(id, credentials);
  expect(entries).toHaveLength(52);
  expect(entries[0]).toEqual({
    id: "0000000000000000000000",
    title: "Song 1",
    artists: ["First artist", "Second artist"],
  });
  expect(entries[50]?.title).toBe("Song 51");
  const urls = fetchMock.mock.calls.map(([input]) => String(input));
  expect(urls.some((url) => url.includes("offset=50"))).toBe(true);
  expect(JSON.stringify(entries)).not.toContain("test-access-token");
  expect(JSON.stringify(entries)).not.toContain("test-secret");
});

it.each([
  [403, "denied access"],
  [429, "rate limited"],
])("reports Spotify HTTP %i without returning a partial playlist", async (code, message) => {
  status = Number(code);
  await expect(spotifyPlaylist(id, credentials)).rejects.toThrow(String(message));
});

it("keeps repeated tracks across pages for review without losing playlist positions", async () => {
  items[50] = items[0];
  const entries = await spotifyPlaylist(id, credentials);
  expect(entries[50]).toEqual(entries[0]);
  expect(entries[51].title).toBe("Song 52");
});

it.each(["missing", "oversized"] as const)(
  "rejects a %s playlist instead of dropping or truncating songs",
  async (problem) => {
    if (problem === "missing") items[1] = { item: null };
    if (problem === "oversized") total = 151;
    await expect(spotifyPlaylist(id, credentials)).rejects.toThrow(
      problem === "missing" ? "songs only" : "at most 150",
    );
  },
);

it("rejects a playlist edited during pagination", async () => {
  snapshots = ["before", "after"];
  await expect(spotifyPlaylist(id, credentials)).rejects.toThrow("changed during import");
});
