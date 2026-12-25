import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS } from "@applycalm/ui";

interface TrainingNoteProps {
  /** Opens ChatGPT's data controls. A preview page passes none, so its button does nothing. */
  readonly open?: (() => Promise<void>) | undefined;
}

/** The press that opens the data controls, and the line that says it did not. */
function useDataControls(open: TrainingNoteProps["open"]) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const press = async (opening: () => Promise<void>) => {
    setFailed(false);
    try {
      await opening();
    } catch {
      setFailed(true);
    }
  };
  return {
    press: open === undefined ? undefined : () => void press(open),
    trouble: failed ? (
      <p role="alert" className="text-small text-danger">
        {t("training.openFailed")}
      </p>
    ) : null,
  };
}

/**
 * Said before a run: a personal ChatGPT plan may train on what Codex sends, with the way to
 * ChatGPT's data controls, where the person turns that off (PRD, principle 4).
 */
export function TrainingNote({ open }: TrainingNoteProps) {
  const { t } = useTranslation();
  const { press, trouble } = useDataControls(open);
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-small text-ink-muted">{t("training.note")}</p>
      <Button size="small" icon={ExternalLink} onClick={press}>
        {t("training.link")}
      </Button>
      {trouble}
    </div>
  );
}

const LINK = "<link>";

interface HandoverNoteProps extends TrainingNoteProps {
  /** Who gets the details, before the words on the training. */
  readonly says: string;
}

/** The same after `says` in one paragraph, for a place where another button leads. */
export function HandoverNote({ says, open }: HandoverNoteProps) {
  const { t } = useTranslation();
  const { press, trouble } = useDataControls(open);
  const [before, after] = t("training.inline", { link: LINK }).split(LINK);
  return (
    <>
      <p className="text-small text-ink-muted wrap-anywhere">
        {says} {before}
        <button
          type="button"
          role="link"
          onClick={press}
          className={`rounded-control text-start text-accent underline underline-offset-2 ${FOCUS}`}
        >
          {t("training.link")}
        </button>
        {after}
      </p>
      {trouble}
    </>
  );
}
