import { useEffect, useRef, useState } from "react";
import { Check, Square } from "lucide-react";
import { useLanguage } from "../lib/language";

const origin = "https://www.youtube-nocookie.com";

// Keep third-party scripts inside the player, away from the organizer's secret link.
function subscribe(frame: HTMLIFrameElement) {
  const target = frame.contentWindow;
  if (!target) return;
  target.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), origin);
  for (const name of ["onStateChange", "onError", "onAutoplayBlocked"]) {
    target.postMessage(
      JSON.stringify({ event: "command", func: "addEventListener", args: [name] }),
      origin,
    );
  }
}

export function YouTubePlayer({
  videoId,
  label,
  disabled,
  drawn,
  onDraw,
  onStop,
}: {
  videoId: string;
  label: string;
  disabled: boolean;
  drawn: boolean;
  onDraw: () => void;
  onStop: () => void;
}) {
  const { t } = useLanguage();
  const frame = useRef<HTMLIFrameElement>(null);
  const submitted = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"waiting" | "started" | "manual" | number>("waiting");
  useEffect(() => {
    let currentVideo = videoId;
    let playing = false;
    let confirmed = false;
    function receive(event: MessageEvent) {
      if (
        event.origin !== origin ||
        !frame.current ||
        event.source !== frame.current.contentWindow ||
        typeof event.data !== "string"
      )
        return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message?.event === "onError" && typeof message.info === "number") {
        playing = false;
        setStatus(message.info);
      } else if (message?.event === "onAutoplayBlocked") {
        setStatus("manual");
      } else if (message?.event === "onStateChange") {
        playing = message.info === 1;
      } else if (message?.event === "initialDelivery" || message?.event === "infoDelivery") {
        const info = message.info;
        currentVideo = info?.videoData?.video_id ?? currentVideo;
        if (info?.playerState !== undefined) playing = info.playerState === 1;
        // Safari can repeatedly signal PLAYING while the video jumps back to 0:00.
        if (!confirmed && playing && currentVideo === videoId && info?.currentTime >= 1) {
          confirmed = true;
          setStatus("started");
        }
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [videoId, attempt]);

  // One draw per selection, even after pause/resume or a manual draw correction.
  useEffect(() => {
    if (drawn) submitted.current = true;
    if (status !== "started" || disabled || submitted.current) return;
    submitted.current = true;
    onDraw();
  }, [status, disabled, drawn, onDraw]);

  return (
    <div className="youtube-player">
      <iframe
        key={attempt}
        ref={frame}
        title={`YouTube: ${label}`}
        src={`${origin}/embed/${encodeURIComponent(videoId)}?enablejsapi=1&autoplay=${attempt === 0 ? 1 : 0}&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`}
        referrerPolicy="strict-origin"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        onLoad={(event) => subscribe(event.currentTarget)}
      />
      {typeof status === "number" ? (
        <p role="alert">
          <strong>{label}</strong> · {t("YouTube error {code}", { code: status })}.{" "}
          {status === 153
            ? t("YouTube didn’t receive the site identity. Check your browser’s referrer settings.")
            : status === 100
              ? t("This video is private or no longer available.")
              : status === 101 || status === 150
                ? t("YouTube doesn’t allow this video to play here. Try opening it on YouTube.")
                : t("YouTube couldn’t play this video. Try again or open it on YouTube.")}
        </p>
      ) : (
        !drawn &&
        status !== "started" && (
          <p role="status">
            <strong>{label}</strong> ·{" "}
            {status === "manual"
              ? t("Press play in the video to start this song.")
              : t(
                  "The draw counts after one second of playback. Press play in the video if needed.",
                )}
          </p>
        )
      )}
      <div className="choice-row">
        <button className="choice" type="button" onClick={onStop} disabled={disabled}>
          <Square size={15} aria-hidden="true" /> {t("Stop")}
        </button>
        <button
          className="choice"
          type="button"
          disabled={disabled}
          onClick={() => {
            setStatus("manual");
            setAttempt((value) => value + 1);
          }}
        >
          {t("Retry without autoplay")}
        </button>
        <a
          className="choice"
          target="_blank"
          rel="noopener noreferrer"
          href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
        >
          {t("Open song on YouTube")}
        </a>
        {!drawn && status !== "started" && (
          <button
            className="choice"
            type="button"
            disabled={disabled}
            onClick={() => {
              submitted.current = true;
              onDraw();
            }}
          >
            <Check size={16} aria-hidden="true" /> {t("Mark this song")}
          </button>
        )}
      </div>
    </div>
  );
}
