import { ActivityIndicator, PixelRatio, View } from "react-native";
import { useBeside, useColours, useLanguage } from "../theme/look.tsx";
import { type Colours, ICON, LINE_HEIGHT, MOST, SIZE, type Size } from "../theme/tokens.ts";

/** The side the phone itself draws it at. */
const DRAWN = 20;

interface SpinnerProps {
  readonly tone?: keyof Colours;
  /** The text it stands before, level with the first line. */
  readonly before?: Size;
}

/** The phone's own sign that something goes on, as large as an icon in its place would be. The words
 * beside it say what does, so a screen reader passes over it. */
export function Spinner({ tone = "progress", before }: SpinnerProps) {
  const colours = useColours();
  const language = useLanguage();
  const beside = useBeside() === "row";
  const scale = PixelRatio.getFontScale();
  const side = ICON.text * Math.min(scale, MOST.mark);
  const line =
    before === undefined || !beside ? side : SIZE[before] * LINE_HEIGHT[language] * scale;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: side,
        height: line,
        alignItems: "center",
        justifyContent: "center",
        ...(before === undefined ? { alignSelf: "center" as const } : {}),
      }}
    >
      <ActivityIndicator
        color={colours[tone]}
        size="small"
        style={{ transform: [{ scale: side / DRAWN }] }}
      />
    </View>
  );
}
