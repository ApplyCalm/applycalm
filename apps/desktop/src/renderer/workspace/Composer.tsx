import { ArrowUp, Square } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "@applycalm/ui";

/**
 * Where the person writes to the agent. While the agent works, its send button reads Stop. A line
 * under the box says that what is written goes to the AI provider (owner, 2026-12-07).
 */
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
  /** Controls at the start of the box's foot, such as the agent picker, as T3 Code's box has. */
  readonly tools?: ReactNode;
}

interface SendButtonsProps {
  readonly working: boolean;
  readonly ready: boolean;
  readonly off: boolean;
  readonly sendOff: boolean;
  readonly onStop: (() => void) | undefined;
}

function SendButtons({ working, ready, off, sendOff, onStop }: SendButtonsProps) {
  const { t } = useTranslation();
  if (!working)
    return (
      <IconButton
        type="submit"
        icon={ArrowUp}
        name={t("composer.send")}
        kind="main"
        disabled={sendOff}
      />
    );
  return (
    <>
      {ready && !off ? (
        <IconButton type="submit" icon={ArrowUp} name={t("composer.queue")} kind="main" />
      ) : null}
      <Button icon={Square} className="h-8" onClick={onStop}>
        {t("composer.stop")}
      </Button>
    </>
  );
}

const BOX = "rounded-sheet border border-line-strong bg-raised p-2 focus-within:border-accent";

export function Composer(props: ComposerProps) {
  const { working, placeholder, off = false, onSend, canSend, onStop, tools } = props;
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const ready = onSend !== undefined && (canSend === undefined || canSend(text));
  const buttons = (
    <SendButtons
      working={working}
      ready={ready}
      off={off}
      sendOff={off || (onSend !== undefined && !ready)}
      onStop={onStop}
    />
  );
  return (
    <div className="mx-4 mb-3 flex flex-col gap-2">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          onSend(text.trim());
          setText("");
        }}
        className={
          tools === undefined ? `${BOX} flex items-end gap-2` : `${BOX} flex flex-col gap-1`
        }
      >
        <label htmlFor="composer" className="sr-only">
          {t("composer.label")}
        </label>
        <textarea
          id="composer"
          dir="auto"
          aria-describedby="composer-note"
          // Over the box's foot, the field takes three lines, so the box still reads as its edge.
          rows={tools === undefined ? 2 : 3}
          placeholder={placeholder ?? t("composer.placeholder")}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-body outline-none placeholder:text-ink-muted"
        />
        {tools === undefined ? (
          buttons
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0">{tools}</div>
            <div className="flex shrink-0 items-center gap-2">{buttons}</div>
          </div>
        )}
      </form>
      {/* The box keeps whatever the person types, and every later turn sends it to the provider. */}
      <p id="composer-note" className="text-small text-ink-muted">
        {t("composer.toProvider")}
      </p>
    </div>
  );
}
