import { Button } from "@applycalm/ui";
import { RotateCcw } from "lucide-react";
import { type ReactNode, useEffectEvent, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

/** The change that failed, once more. */
interface Again {
  /** Gets the button, which a question gives the focus back to. */
  readonly onPress: (button: HTMLElement) => void;
  readonly trying: boolean;
  /** How often it failed too. A screen reader says the words again each time. */
  readonly tries: number;
  /** Gives the focus to something else once the notice is gone with it. */
  readonly giveBack: () => void;
}

interface SaveNoticeProps {
  readonly children: ReactNode;
  readonly onDismiss: () => void;
  readonly again?: Again;
}

/** A change that could not be saved, over the page, until it is saved or the person dismisses it. */
export function SaveNotice({ children, onDismiss, again }: SaveNoticeProps) {
  const { t } = useTranslation();
  const notice = useRef<HTMLDivElement>(null);
  const leaves = useEffectEvent(() => {
    // The notice is still there now. A person who went on to another control keeps their place.
    if (notice.current?.contains(document.activeElement) !== true) return;
    queueMicrotask(() => again?.giveBack());
  });
  useLayoutEffect(() => () => leaves(), []);
  return (
    <div
      ref={notice}
      role="alert"
      className="flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-2 text-body text-danger"
    >
      <span key={again?.tries} className="min-w-0 break-words">
        {children}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {again === undefined ? null : (
          <Button
            size="small"
            icon={RotateCcw}
            aria-busy={again.trying}
            aria-disabled={again.trying}
            onClick={(event) => {
              if (!again.trying) again.onPress(event.currentTarget);
            }}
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
