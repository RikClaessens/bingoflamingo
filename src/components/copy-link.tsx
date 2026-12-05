import { useState } from "react";
import { Copy } from "lucide-react";
import { useLanguage } from "../lib/language";

export function CopyLink({ path, label }: { path: string; label: string }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState("");
  const [manualLink, setManualLink] = useState("");
  async function copy() {
    const link = `${window.location.origin}${path}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const previous = document.activeElement;
        const field = document.createElement("textarea");
        field.value = link;
        field.readOnly = true;
        field.style.cssText =
          "position:fixed;top:0;left:0;opacity:0;font-size:16px;pointer-events:none";
        document.body.append(field);
        try {
          field.focus({ preventScroll: true });
          field.select();
          field.setSelectionRange(0, link.length);
          if (!document.execCommand?.("copy")) throw new Error("Copy command was not available.");
        } finally {
          field.remove();
          if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
        }
      }
      setManualLink("");
      setStatus(t("Copied!"));
    } catch {
      setManualLink(link);
      setStatus(t("Could not copy automatically. Select the link below and copy it."));
    }
  }
  return (
    <div className="copy-link">
      <button type="button" className="secondary" onClick={copy}>
        <Copy size={16} /> {label}
      </button>
      {status && <span role="status">{status}</span>}
      {manualLink && (
        <input
          aria-label={t("Link to copy")}
          value={manualLink}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
    </div>
  );
}
