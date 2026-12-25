import type { LucideIcon } from "lucide-react-native";
import { PixelRatio, View } from "react-native";
import { isRightToLeft } from "../languages.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import { type Colours, ICON, LINE_HEIGHT, MOST, SIZE, type Size } from "../theme/tokens.ts";

interface IconProps {
  readonly icon: LucideIcon;
  readonly tone?: keyof Colours;
  readonly size?: keyof typeof ICON;
  /** The text it stands before. It stays level with the first line when the text takes several. */
  readonly before?: Size | undefined;
  /** How far that text grows. */
  readonly maxFontSizeMultiplier?: number;
  /** It points along the line, so it is turned round in a language read from right to left. */
  readonly pointing?: boolean;
  /** Drawn full, as the sign for Stop is, which a box to tick would look like otherwise. */
  readonly full?: boolean;
  /** False in the title bar, whose own parts do not grow. */
  readonly grows?: boolean;
}

/** An icon beside the word that says the same, so a screen reader passes it over. */
export function Icon({
  icon: Drawn,
  tone = "inkMuted",
  size = "text",
  before,
  maxFontSizeMultiplier = Infinity,
  pointing = false,
  full = false,
  grows = true,
}: IconProps) {
  const colours = useColours();
  const language = useLanguage();
  const turned = pointing && isRightToLeft(language);
  const scale = Math.min(PixelRatio.getFontScale(), maxFontSizeMultiplier);
  const line = before === undefined ? undefined : SIZE[before] * LINE_HEIGHT[language] * scale;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: line, justifyContent: "center", transform: turned ? [{ scaleX: -1 }] : [] }}
    >
      <Drawn
        color={colours[tone]}
        fill={full ? colours[tone] : "none"}
        size={ICON[size] * (grows ? Math.min(scale, MOST.mark) : 1)}
        strokeWidth={1.75}
      />
    </View>
  );
}
