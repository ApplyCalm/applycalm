import { IconButton } from "@applycalm/ui";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ROW } from "./PointBar.tsx";

interface PaneNoticeProps {
  readonly part: string;
  readonly words: string;
  readonly onDismiss: () => void;
}

/** Why the browser did not do what the person asked, in a row under its toolbar. */
export function PaneNotice({ part, words, onDismiss }: PaneNoticeProps) {
  const { t } = useTranslation();
  return (
    <div data-part={part} className={ROW}>
      <p role="alert" className="min-w-0 flex-1">
        {words}
      </p>
      <IconButton icon={X} name={t("browser.profileDismiss")} onClick={onDismiss} />
    </div>
  );
}
