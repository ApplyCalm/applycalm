import { ArrowUp, Square } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "@applycalm/ui";

/** Where the person writes to the agent. While the agent works, its send button reads Stop. */
interface ComposerProps {
  readonly working: boolean;
  /** What the empty box asks for, when it is not a message to the agent at work. */
  readonly placeholder?: string;
  /** Send is off, while no agent is there to read the message. */
  readonly off?: boolean;
  /** Sends the text written, which `canSend` allows. */
  readonly onSend?: (text: string) => void;
  readonly canSend?: (text: string) => boolean;
  /** The person's Stop, while the agent works. */
  readonly onStop?: () => void;
}

export function Composer(props: ComposerProps) {
  const { working, placeholder, off = false, onSend, canSend, onStop } = props;
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const ready = onSend !== undefined && (canSend === undefined || canSend(text));
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        onSend(text.trim());
        setText("");
      }}
      className="mx-4 mb-3 flex items-end gap-2 rounded-sheet border border-line-strong bg-raised p-2 focus-within:border-accent"
    >
      <label htmlFor="composer" className="sr-only">
        {t("composer.label")}
      </label>
      <textarea
        id="composer"
        dir="auto"
        rows={2}
        placeholder={placeholder ?? t("composer.placeholder")}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-body outline-none placeholder:text-ink-muted"
      />
      {working ? (
        <>
          {ready && !off ? (
            <IconButton type="submit" icon={ArrowUp} name={t("composer.queue")} kind="main" />
          ) : null}
          <Button icon={Square} className="h-8" onClick={onStop}>
            {t("composer.stop")}
          </Button>
        </>
      ) : (
        <IconButton
          type="submit"
          icon={ArrowUp}
          name={t("composer.send")}
          kind="main"
          disabled={off || (onSend !== undefined && !ready)}
        />
      )}
    </form>
  );
}
