import type { LucideIcon } from "lucide-react-native";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import { Modal, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBeside, useColours, useShade } from "../theme/look.tsx";
import { CORNER, HAIRLINE, SPACE, WIDEST } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { Said } from "./Said.tsx";
import { Words } from "./Words.tsx";

interface QuestionProps {
  readonly title: string;
  readonly help: string;
  readonly yes: string;
  /** The mark on the yes, which starts something again unless it is said. */
  readonly icon?: LucideIcon;
  readonly danger?: boolean;
  /** Why the yes did not work, in words. */
  readonly failed?: string | undefined;
  readonly onYes: () => void;
  readonly onNo: () => void;
}

/** A question over the screen, before something that cannot be taken back at once. */
export function Question(props: QuestionProps) {
  const { title, help, yes, icon = RotateCw, danger = false, failed, onYes, onNo } = props;
  const { t } = useTranslation();
  const colours = useColours();
  const shade = useShade();
  const { top, bottom } = useSafeAreaInsets();
  // Huge text leaves no room over fixed buttons, so they come after the text there.
  const roomy = useBeside() === "row";
  const buttons = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>
      {danger ? (
        <Button label={yes} kind="danger" onPress={onYes} />
      ) : (
        <Button label={yes} kind="main" icon={icon} onPress={onYes} />
      )}
      <Button label={t("action.cancel")} onPress={onNo} />
    </View>
  );
  return (
    <Modal transparent animationType="fade" onRequestClose={onNo} statusBarTranslucent>
      <View
        accessibilityViewIsModal
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: shade,
          paddingTop: top + SPACE.xl,
          paddingBottom: bottom + SPACE.l,
          paddingHorizontal: SPACE.l,
        }}
      >
        <View
          style={{
            flexShrink: 1,
            width: "100%",
            maxWidth: WIDEST,
            alignSelf: "center",
            borderRadius: CORNER.sheet,
            borderWidth: HAIRLINE,
            borderColor: colours.lineStrong,
            backgroundColor: colours.raised,
          }}
        >
          <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
            <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>
              <Words size="heading" weight="medium" heading>
                {title}
              </Words>
              <Words tone="inkMuted">{help}</Words>
              {failed === undefined ? null : <Said tone="danger">{failed}</Said>}
            </View>
            {roomy ? null : buttons}
          </ScrollView>
          {roomy ? buttons : null}
        </View>
      </View>
    </Modal>
  );
}
