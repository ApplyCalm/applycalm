import type { LucideIcon } from "lucide-react-native";
import { PixelRatio, View } from "react-native";
import { useColours, useLanguage } from "../theme/look.tsx";
import { type Colours, ICON, LINE_HEIGHT, MOST, SIZE, type Size } from "../theme/tokens.ts";

interface IconProps {
  readonly icon: LucideIcon;
  readonly tone?: keyof Colours;
  readonly size?: keyof typeof ICON;
  /** The text it stands before. It stays level with the first line when the text takes several. */
  readonly before?: Size;
  /** False in the title bar, whose own parts do not grow. */
  readonly grows?: boolean;
}

/** An icon beside the word that says the same, so a screen reader passes it over. */
export function Icon({
  icon: Drawn,
  tone = "inkMuted",
  size = "text",
  before,
  grows = true,
}: IconProps) {
  const colours = useColours();
  const language = useLanguage();
  const scale = PixelRatio.getFontScale();
  const line = before === undefined ? undefined : SIZE[before] * LINE_HEIGHT[language] * scale;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: line, justifyContent: "center" }}
    >
      <Drawn
        color={colours[tone]}
        size={ICON[size] * (grows ? Math.min(scale, MOST.mark) : 1)}
        strokeWidth={1.75}
      />
    </View>
  );
}
