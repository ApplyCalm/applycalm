import ChevronDown from "lucide-react-native/icons/chevron-down";
import { ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { Fade } from "./Fade.tsx";
import { Icon } from "./Icon.tsx";
import { Said } from "./Said.tsx";
import { Sheet } from "./Sheet.tsx";
import { SheetTitle } from "./SheetTitle.tsx";
import { useMoreBelow } from "./use-more-below.ts";
import { Words } from "./Words.tsx";

interface QuestionProps {
  readonly title: string;
  readonly help: string;
  readonly yes: string;
  readonly danger?: boolean;
  /** Why the yes did not work, in words. */
  readonly failed?: string | undefined;
  /** The yes can't be pressed now, as the button that asked can't. */
  readonly off?: boolean;
  readonly onYes: () => void;
  readonly onNo: () => void;
}

/** The sign that a sheet goes on under its edge, where its buttons are. */
function More() {
  return (
    <>
      <Fade height={SPACE.xxl * 2} on="raised" />
      <View
        pointerEvents="none"
        style={{ position: "absolute", bottom: SPACE.xs, start: 0, end: 0, alignItems: "center" }}
      >
        <Icon icon={ChevronDown} size="alone" tone="link" />
      </View>
    </>
  );
}

/** A question over the screen, before something that cannot be taken back at once. */
export function Question(props: QuestionProps) {
  const { title, help, yes, danger = false, failed, off = false, onYes, onNo } = props;
  const { t } = useTranslation();
  // Huge text leaves no room over fixed buttons, so they come after the text there.
  const roomy = useBeside() === "row";
  const buttons = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>
      <Button label={yes} kind={danger ? "danger" : "main"} disabled={off} onPress={onYes} />
      <Button label={t("action.cancel")} onPress={onNo} />
    </View>
  );
  const { more, ...reads } = useMoreBelow();
  return (
    <Sheet onClose={onNo}>
      <ScrollView
        {...reads}
        alwaysBounceVertical={false}
        scrollEventThrottle={16}
        style={{ flexGrow: 0, flexShrink: 1 }}
      >
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>
          <SheetTitle>{title}</SheetTitle>
          <Words tone="inkMuted">{help}</Words>
          {failed === undefined ? null : <Said tone="danger">{failed}</Said>}
        </View>
        {roomy ? null : buttons}
      </ScrollView>
      {/* Without it a long question at huge text looks as if it had no buttons. */}
      {more && !roomy ? <More /> : null}
      {roomy ? buttons : null}
    </Sheet>
  );
}
