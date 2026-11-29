import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { Heart, MessageCircleHeart, Send, X } from "lucide-react";
import { api } from "../lib/api";
import { useLanguage } from "../lib/language";

type Theme = "system" | "light" | "dark";
export function Shell({ children }: { children: ReactNode }) {
  const { t, language, setLanguage } = useLanguage();
  const [theme, setTheme] = useState<Theme>("system");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("bingoflamingo.theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      console.error("Theme preference could not be read.");
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = theme;
  }, [theme, language]);
  function changeTheme(value: Theme) {
    setTheme(value);
    try {
      localStorage.setItem("bingoflamingo.theme", value);
    } catch {
      alert(t("Your browser could not save the theme preference."));
    }
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      await api.feedback({ message, name, email, website });
      setMessage("");
      setStatus(t("Thanks! Your note is on its way."));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : t("Something went wrong"));
    } finally {
      setBusy(false);
    }
  }
  const donationUrl = import.meta.env.VITE_DONATION_URL;
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/">
          <img src="/flamingo.png" alt="" />
          Bingo<span>Flamingo</span>
        </a>
        <div className="settings">
          <label>
            <span className="sr-only">{t("Language")}</span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value === "nl" ? "nl" : "en")}
            >
              <option value="en">EN</option>
              <option value="nl">NL</option>
            </select>
          </label>
          <label>
            <span className="sr-only">{t("Theme")}</span>
            <select value={theme} onChange={(event) => changeTheme(event.target.value as Theme)}>
              <option value="system">{t("System")}</option>
              <option value="light">{t("Light")}</option>
              <option value="dark">{t("Dark")}</option>
            </select>
          </label>
        </div>
      </header>
      <main>{children}</main>
      <footer>
        <span>
          Made for little moments of joy <Heart size={14} aria-hidden="true" />
        </span>
        {donationUrl && (
          <a href={donationUrl} target="_blank" rel="noopener noreferrer">
            {t("Support the flamingo")} ♥
          </a>
        )}
      </footer>
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <button className="feedback-fab" type="button" aria-label={t("Feedback")}>
            <MessageCircleHeart size={23} />
          </button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="dialog">
            <div className="dialog-head">
              <img src="/flamingo.png" alt="" />
              <div>
                <Dialog.Title>{t("Send the flamingo a note")}</Dialog.Title>
                <Dialog.Description>💌</Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close">
                <X size={20} />
              </Dialog.Close>
            </div>
            <form className="stack" onSubmit={send}>
              <label>
                {t("Your message")}
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  required
                  maxLength={5000}
                  rows={4}
                />
              </label>
              <label>
                {t("Name (optional)")}
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={100}
                />
              </label>
              <label>
                {t("Email (optional)")}
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={254}
                />
              </label>
              <input
                className="honeypot"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />
              {status && <p role="status">{status}</p>}
              <button className="primary" disabled={busy || !message.trim()}>
                <Send size={17} /> {t("Send")}
              </button>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
