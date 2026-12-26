import { ClipboardPasteButton, getStringAsync, isPasteButtonAvailable } from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { useWindowDimensions } from "react-native";
import { usePhoneLanguage } from "../native/this-phone.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import { LINE_HEIGHT, SIZE, SPACE, TOUCH } from "../theme/tokens.ts";
import { Button } from "./Button.tsx";

/** How wide the iPhone's button stands beside its height, with its word and without. */
const WIDE = { iconAndLabel: 2.5, iconOnly: 1.25 } as const;

interface PasteButtonProps {
  /** Gets the text the person copied, empty where the phone gave none. */
  readonly onPaste: (copied: string) => void;
}

/** Reads what the person copied, only when they press it. The iPhone's own button does so without
 * asking them again. Its word is in the phone's language, so it stands without one in another. */
export function PasteButton({ onPaste }: PasteButtonProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const { fontScale } = useWindowDimensions();
  const shows = usePhoneLanguage() === useLanguage() ? "iconAndLabel" : "iconOnly";
  if (!isPasteButtonAvailable)
    return (
      <Button
        kind="quiet"
        label={t("action.paste")}
        onPress={() =>
          void getStringAsync().then(onPaste, () => {
            onPaste("");
          })
        }
      />
    );
  // It takes a fixed size alone, so it gets the height another button has at this text size.
  const height = Math.max(TOUCH, SIZE.body * LINE_HEIGHT.en * fontScale + 2 * SPACE.m);
  return (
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
}
