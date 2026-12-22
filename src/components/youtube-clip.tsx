import { youtubeVideoId, type youtubeClipSchema } from "../../shared/quiz";
import type { z } from "zod";
import { useLanguage } from "../lib/language";

export function YouTubeClip({
  clip,
  autoplay = false,
}: {
  clip: z.infer<typeof youtubeClipSchema>;
  autoplay?: boolean;
}) {
  const { t } = useLanguage();
  const id = youtubeVideoId(clip.url);
  if (!id) return null;
  const params = new URLSearchParams({
    start: String(clip.start),
    end: String(clip.start + clip.duration),
    autoplay: autoplay ? "1" : "0",
    playsinline: "1",
    rel: "0",
  });
  return (
    <div className="quiz-video stack">
      <iframe
        title={t("YouTube fragment")}
        src={`https://www.youtube.com/embed/${id}?${params}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
      {autoplay && (
        <small>
          {t("If playback doesn't start, press play on the video. Sound may require a click.")}
        </small>
      )}
    </div>
  );
}
