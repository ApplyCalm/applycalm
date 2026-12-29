import { ArrowLeft, ArrowRight, RotateCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@applycalm/ui";
import type { TabState } from "../../shared/browser.ts";

interface HistoryButtonsProps {
  readonly state: TabState | undefined;
  readonly onTrouble: () => void;
  /** The tab took a press, so what the pane said in place of its page is over. */
  readonly onAnswer: () => void;
}

/** Back, forward and reload, at the start of the browser's toolbar. */
export function HistoryButtons({ state, onTrouble, onAnswer }: HistoryButtonsProps) {
  const { t } = useTranslation();
  return (
    <>
      <IconButton
        icon={ArrowLeft}
        pointing
        name={t("browser.back")}
        disabled={state?.canGoBack !== true}
        onClick={() => {
          void window.applycalm.goBack().then(onAnswer, onTrouble);
        }}
      />
      <IconButton
        icon={ArrowRight}
        pointing
        name={t("browser.forward")}
        disabled={state?.canGoForward !== true}
        onClick={() => {
          void window.applycalm.goForward().then(onAnswer, onTrouble);
        }}
      />
      <IconButton
        icon={RotateCw}
        name={t("browser.reload")}
        disabled={state === undefined}
        onClick={() => {
          void window.applycalm.reload().then(onAnswer, onTrouble);
        }}
      />
    </>
  );
}
