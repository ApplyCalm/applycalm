import { Button, ConfirmDialog } from "@applycalm/ui";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

interface StartOverProps {
  /** A Save is under way, which nothing may cut short. */
  readonly held: boolean;
  readonly startOver: (() => void) | undefined;
  /** What the review leaves behind in its own words, where that is no file. */
  readonly words?: { readonly title: string; readonly body: string } | undefined;
}

/** Sets the review aside for its files, and asks first. Leaving the page keeps it instead. */
export function StartOver({ held, startOver, words }: StartOverProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button
        kind="quiet"
        icon={RotateCcw}
        aria-disabled={held}
        className="aria-disabled:text-line-strong aria-disabled:hover:bg-transparent"
        onClick={held ? undefined : () => setAsking(true)}
      >
        {t("import.startOver")}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={words?.title ?? t("import.startOverTitle")}
        confirm={t("import.startOver")}
        cancel={t("import.startOverKeep")}
        onConfirm={() => {
          setAsking(false);
          startOver?.();
        }}
      >
        <p className="text-body">{words?.body ?? t("import.startOverBody")}</p>
      </ConfirmDialog>
    </>
  );
}
