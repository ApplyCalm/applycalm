import { Button, IconButton } from "@applycalm/ui";
import { RotateCcw, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ROW } from "./PointBar.tsx";

interface PaneNoticeProps {
  readonly part: string;
  readonly words: string;
  /** Does it once more, where that can help. */
  readonly again?: (() => void) | undefined;
  readonly onDismiss: () => void;
}

/** Why the browser did not do what the person asked, in a row under its toolbar. */
export function PaneNotice({ part, words, again, onDismiss }: PaneNoticeProps) {
  const { t } = useTranslation();
  return (
    <div data-part={part} className={ROW}>
      <p role="alert" className="min-w-0 flex-1">
        {words}
      </p>
      {again === undefined ? null : (
        <Button size="small" icon={RotateCcw} onClick={again}>
          {t("run.tryAgain")}
        </Button>
      )}
      <IconButton icon={X} name={t("browser.profileDismiss")} onClick={onDismiss} />
    </div>
  );
}
