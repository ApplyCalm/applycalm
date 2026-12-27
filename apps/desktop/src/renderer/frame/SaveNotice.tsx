import { Button } from "@applycalm/ui";
import { RotateCcw } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

interface SaveNoticeProps {
  readonly children: ReactNode;
  readonly onDismiss: () => void;
  /** Makes the change once more. It ends when the change does, saved or not. */
  readonly again?: () => Promise<void>;
  /** How often that failed too. A screen reader says the words again each time. */
  readonly tries?: number;
}

/** A change that could not be saved, over the page, until it is saved or the person dismisses it. */
export function SaveNotice({ children, onDismiss, again, tries = 0 }: SaveNoticeProps) {
  const { t } = useTranslation();
  const [trying, setTrying] = useState(false);
  const press = async (change: () => Promise<void>) => {
    setTrying(true);
    await change();
    // One that was saved has taken this notice away by now.
    setTrying(false);
  };
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-2 text-body text-danger"
    >
      <span key={tries} className="min-w-0 break-words">
        {children}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {again === undefined ? null : (
          <Button
            size="small"
            icon={RotateCcw}
            aria-busy={trying}
            aria-disabled={trying}
            onClick={trying ? undefined : () => void press(again)}
          >
            {t("run.tryAgain")}
          </Button>
        )}
        <Button size="small" onClick={onDismiss}>
          {t("errors.dismiss")}
        </Button>
      </span>
    </div>
  );
}
