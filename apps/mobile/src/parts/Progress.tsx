import { View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";

interface ProgressProps {
  /** How far it is, from 0 to 1. */
  readonly share: number;
}

/** How far something is, as a line that fills from the side the language starts at. The words beside
 * it say the same, so a screen reader passes over it. */
export function Progress({ share }: ProgressProps) {
  const colours = useColours();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        flexDirection: "row",
        height: SPACE.xs,
        overflow: "hidden",
        borderRadius: SPACE.xs,
        backgroundColor: colours.lit,
      }}
    >
      <View style={{ flex: share, backgroundColor: colours.progress }} />
      <View style={{ flex: 1 - share }} />
    </View>
  );
}
