import { useEffect } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { Words, type WordsProps } from "./Words.tsx";

interface SaidProps extends Pick<
  WordsProps,
  "size" | "weight" | "tone" | "centred" | "fills" | "maxFontSizeMultiplier"
> {
  readonly children: string;
}

/** Words that come up by themselves, which a screen reader says as they do. */
export function Said({ children, ...look }: SaidProps) {
  useEffect(() => {
    // An iPhone has no live region, so the app tells VoiceOver itself.
    if (Platform.OS === "ios")
      AccessibilityInfo.announceForAccessibilityWithOptions(children, { queue: true });
  }, [children]);
  return (
    <Words {...look} accessibilityLiveRegion="polite">
      {children}
    </Words>
  );
}
