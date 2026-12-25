import { ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { Said } from "./Said.tsx";
import { Sheet } from "./Sheet.tsx";
import { SheetTitle } from "./SheetTitle.tsx";
import { Words } from "./Words.tsx";

interface QuestionProps {
  readonly title: string;
  readonly help: string;
  readonly yes: string;
  readonly danger?: boolean;
  /** Why the yes did not work, in words. */
  readonly failed?: string | undefined;
  readonly onYes: () => void;
  readonly onNo: () => void;
}

/** A question over the screen, before something that cannot be taken back at once. */
export function Question(props: QuestionProps) {
  const { title, help, yes, danger = false, failed, onYes, onNo } = props;
  const { t } = useTranslation();
  // Huge text leaves no room over fixed buttons, so they come after the text there.
  const roomy = useBeside() === "row";
  const buttons = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>
      <Button label={yes} kind={danger ? "danger" : "main"} onPress={onYes} />
      <Button label={t("action.cancel")} onPress={onNo} />
    </View>
  );
  return (
    <Sheet onClose={onNo}>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>
          <SheetTitle>{title}</SheetTitle>
          <Words tone="inkMuted">{help}</Words>
          {failed === undefined ? null : <Said tone="danger">{failed}</Said>}
        </View>
        {roomy ? null : buttons}
      </ScrollView>
      {roomy ? buttons : null}
    </Sheet>
  );
}
