import type { HandBackChoice } from "@applycalm/core/phone-link/live-tab";
import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { SheetBody } from "./sheet-ends.tsx";

interface QuestionProps {
  readonly onAnswer: (answer: HandBackChoice["answer"]) => void;
}

export function HandBackQuestion({ onAnswer }: QuestionProps) {
  const { t } = useTranslation();
  const buttons = (
    <>
      <Button label={t("browser.continueFilling")} onPress={() => onAnswer("fill")} />
      <Button label={t("browser.itArrived")} onPress={() => onAnswer("applied")} />
      <Button label={t("action.cancel")} onPress={() => onAnswer("cancel")} />
    </>
  );
  return (
    <SheetBody buttons={buttons}>
      <SheetTitle>{t("browser.didItArrive")}</SheetTitle>
      <Words>{t("browser.beforeFilling")}</Words>
    </SheetBody>
  );
}
