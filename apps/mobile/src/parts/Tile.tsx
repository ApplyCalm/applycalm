import type { LucideIcon } from "lucide-react-native";
import { useWindowDimensions, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, MOST, SIDE } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";

/** The side of a tile, which grows with the text beside it. */
export function useTileSide(side: number): number {
  return side * Math.max(1, Math.min(useWindowDimensions().fontScale, MOST.mark));
}

/** An icon on a quiet ground, as large as a company's initial. */
export function Tile({
  icon,
  large = false,
}: {
  readonly icon: LucideIcon;
  readonly large?: boolean;
}) {
  const colours = useColours();
  const side = useTileSide(large ? SIDE.head : SIDE.tile);
  return (
    <View
      style={{
        width: side,
        height: side,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: large ? CORNER.head : CORNER.tile,
        backgroundColor: colours.lit,
      }}
    >
      <Icon icon={icon} tone="ink" size="alone" />
    </View>
  );
}
