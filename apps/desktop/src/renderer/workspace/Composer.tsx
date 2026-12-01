import { ArrowUp, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "@applycalm/ui";

/** Where the person writes to the agent. While the agent works, its send button reads Stop. */
interface ComposerProps {
  readonly working: boolean;
  /** What the empty box asks for, when it is not a message to the agent at work. */
  readonly placeholder?: string;
  /** Send is off, while no agent is there to read the message. */
  readonly off?: boolean;
}

export function Composer({ working, placeholder, off = false }: ComposerProps) {
  const { t } = useTranslation();
  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      className="m-3 mt-0 flex items-end gap-2 rounded-sheet border border-line-strong bg-raised p-2 focus-within:border-accent"
    >
      <label htmlFor="composer" className="sr-only">
        {t("composer.label")}
      </label>
      <textarea
        id="composer"
        dir="auto"
        rows={2}
        placeholder={placeholder ?? t("composer.placeholder")}
        className="min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-body outline-none placeholder:text-ink-muted"
      />
      {working ? (
        <Button icon={Square} className="h-8">
          {t("composer.stop")}
        </Button>
      ) : (
        <IconButton
          type="submit"
          icon={ArrowUp}
          name={t("composer.send")}
          kind="main"
          disabled={off}
        />
      )}
    </form>
  );
}
