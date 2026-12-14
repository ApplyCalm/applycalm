import { ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";

/**
 * Said before a run: a personal ChatGPT plan may train on what Codex sends, with the way to
 * ChatGPT's data controls, where the person turns that off (PRD, principle 4).
 */
export function TrainingNote() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-small text-ink-muted">{t("training.note")}</p>
      <Button
        size="small"
        icon={ExternalLink}
        onClick={() => void window.applycalm.openDataControls()}
      >
        {t("training.link")}
      </Button>
    </div>
  );
}
