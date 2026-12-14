import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";

interface TrainingNoteProps {
  /** Opens ChatGPT's data controls. A preview page passes none, so its button does nothing. */
  readonly open?: (() => Promise<void>) | undefined;
}

/**
 * Said before a run: a personal ChatGPT plan may train on what Codex sends, with the way to
 * ChatGPT's data controls, where the person turns that off (PRD, principle 4).
 */
export function TrainingNote({ open }: TrainingNoteProps) {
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
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-small text-ink-muted">{t("training.note")}</p>
      <Button
        size="small"
        icon={ExternalLink}
        onClick={open === undefined ? undefined : () => void press(open)}
      >
        {t("training.link")}
      </Button>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("training.openFailed")}
        </p>
      ) : null}
    </div>
  );
}
