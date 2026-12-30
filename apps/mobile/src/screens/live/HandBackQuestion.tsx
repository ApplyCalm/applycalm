import type { HandBackChoice } from "@applycalm/core/phone-link/live-tab";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";

interface QuestionProps {
  readonly onAnswer: (answer: HandBackChoice["answer"]) => void;
}

/** As in Send it, the buttons scroll with the words when the person uses very large text. */
export function HandBackQuestion({ onAnswer }: QuestionProps) {
  const { t } = useTranslation();
  const roomy = useBeside() === "row";
  const buttons = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>
      <Button label={t("browser.continueFilling")} onPress={() => onAnswer("fill")} />
      <Button label={t("browser.itArrived")} onPress={() => onAnswer("applied")} />
      <Button label={t("action.cancel")} onPress={() => onAnswer("cancel")} />
    </View>
  );
  return (
    <>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>
          <SheetTitle>{t("browser.didItArrive")}</SheetTitle>
          <Words>{t("browser.beforeFilling")}</Words>
        </View>
        {roomy ? null : buttons}
      </ScrollView>
      {roomy ? buttons : null}
    </>
  );
}
