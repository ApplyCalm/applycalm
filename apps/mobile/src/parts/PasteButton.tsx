import { ClipboardPasteButton, getStringAsync, isPasteButtonAvailable } from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";
import { usePhoneLanguage } from "../native/this-phone.ts";
import { useBeside, useColours, useLanguage } from "../theme/look.tsx";
import { LINE_HEIGHT, SIZE, SPACE, TOUCH } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";
import { Words } from "./Words.tsx";

/** How wide the iPhone's button stands beside its height, with its word and without. */
const WIDE = { iconAndLabel: 2.5, iconOnly: 1.25 } as const;

interface PasteButtonProps {
  /** Says what it does, beside an iPhone's button that stands without a word. */
  readonly help: string;
  /** Gets the text the person copied, empty where the phone gave none. */
  readonly onPaste: (copied: string) => void;
}

/** Reads what the person copied, only when they press it. The iPhone's own button does so without
 * asking them again. Its word is in the phone's language, so it stands without one in another. */
export function PasteButton({ help, onPaste }: PasteButtonProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const beside = useBeside();
  const { fontScale } = useWindowDimensions();
  const shows = usePhoneLanguage() === useLanguage() ? "iconAndLabel" : "iconOnly";
  if (!isPasteButtonAvailable)
    return (
      <View style={{ alignSelf: "flex-start" }}>
        <Button
          label={t("action.paste")}
          onPress={() =>
            void getStringAsync().then(onPaste, () => {
              onPaste("");
            })
          }
        />
      </View>
    );
  // It takes a fixed size alone, so it gets the height another button has at this text size.
  const height = Math.max(TOUCH, SIZE.body * LINE_HEIGHT.en * fontScale + 2 * SPACE.m);
  const button = (
    <ClipboardPasteButton
      acceptedContentTypes={["plain-text", "url"]}
      backgroundColor={colours.lit}
      foregroundColor={colours.ink}
      cornerStyle="large"
      displayMode={shows}
      onPress={(data) => onPaste(data.type === "text" ? data.text : "")}
      style={{ alignSelf: "flex-start", height, width: height * WIDE[shows], maxWidth: "100%" }}
    />
  );
  if (shows === "iconAndLabel") return button;
  return (
    <View
      style={{
        flexDirection: beside,
        alignItems: beside === "row" ? "center" : "flex-start",
        gap: SPACE.m,
      }}
    >
      {button}
      <Words size="small" tone="inkMuted" fills={beside === "row"}>
        {help}
      </Words>
    </View>
  );
}
