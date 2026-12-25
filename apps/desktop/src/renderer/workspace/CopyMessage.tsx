// Copies the words of a message in the feed, as T3 Code's MessageCopyButton does. It shows over
// the message, so it takes no room in the feed.
import { IconButton } from "@applycalm/ui";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const SHOWN_MS = 2000;
/** A button that shows by the pointer or the keyboard on its message, or while one there asks. */
export const HIDDEN =
  "pointer-events-none opacity-0 group-hover/message:pointer-events-auto group-hover/message:opacity-100 group-focus-within/message:pointer-events-auto group-focus-within/message:opacity-100 group-has-data-asking/message:pointer-events-auto group-has-data-asking/message:opacity-100";
const ICONS = { idle: Copy, copied: Check, failed: TriangleAlert } as const;

interface CopyMessageProps {
  readonly text: string;
  /** Where it stands by the message, unless what holds it does. */
  readonly className?: string;
}

export function CopyMessage({ text, className = "" }: CopyMessageProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<keyof typeof ICONS>("idle");
  useEffect(() => {
    if (state === "idle") return undefined;
    const timer = setTimeout(() => setState("idle"), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await window.applycalm.copyText(text);
      setState("copied");
    } catch (error) {
      console.error(error);
      setState("failed");
    }
  };
  const names = {
    idle: t("feed.copyMessage"),
    copied: t("feed.messageCopied"),
    failed: t("feed.messageNotCopied"),
  };
  return (
    <span className={`flex ${className} ${state === "idle" ? HIDDEN : ""}`}>
      <IconButton
        size="small"
        data-copy-message=""
        icon={ICONS[state]}
        name={names[state]}
        className={state === "failed" ? "text-danger" : ""}
        onClick={() => void copy()}
      />
      <span role="status" className="sr-only">
        {state === "idle" ? null : names[state]}
      </span>
    </span>
  );
}
