import { siSpotify } from "simple-icons/icons";
import { useLanguage } from "../lib/language";

export function SpotifyLink({ playlistId }: { playlistId: string }) {
  const { t } = useLanguage();
  return (
    <a
      className="spotify-link"
      href={`https://open.spotify.com/playlist/${playlistId}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true">
        <path fill="currentColor" d={siSpotify.path} />
      </svg>
      {t("Song information from Spotify")}
    </a>
  );
}
