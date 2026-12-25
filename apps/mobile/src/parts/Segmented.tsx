import type { LucideIcon } from "lucide-react-native";
import { Pressable, useWindowDimensions, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface Part<T> {
  readonly value: T;
  readonly label: string;
  readonly icon: LucideIcon;
}

interface SegmentedProps<T> {
  readonly label: string;
  readonly parts: readonly Part<T>[];
  readonly chosen: T;
  readonly onChoose: (value: T) => void;
}

/** From this text size on, three words no longer fit beside each other on a small phone. */
const LARGE_TEXT = 1.3;

/** A few choices side by side, with the chosen one on a ground of its own. */
export function Segmented<T extends string>({ label, parts, chosen, onChoose }: SegmentedProps<T>) {
  const colours = useColours();
  const beside = useWindowDimensions().fontScale < LARGE_TEXT;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{
        flexDirection: beside ? "row" : "column",
        padding: SPACE.xs,
        borderRadius: CORNER.card,
        backgroundColor: colours.raised,
      }}
    >
      {parts.map(({ value, label: words, icon }) => {
        const tone = value === chosen ? "link" : "ink";
        return (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === chosen }}
            onPress={() => onChoose(value)}
            style={({ pressed }) => ({
              ...(beside ? { flex: 1 } : {}),
              minHeight: TOUCH,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: SPACE.s,
              paddingHorizontal: SPACE.s,
              borderRadius: CORNER.head,
              backgroundColor: value === chosen || pressed ? colours.lit : undefined,
            })}
          >
            <Icon {...{ icon, tone }} />
            <Words size="small" weight={value === chosen ? "strong" : "regular"} tone={tone}>
              {words}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}
