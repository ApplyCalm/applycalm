import type { LucideIcon } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface ChipProps {
  readonly label: string;
  readonly chosen: boolean;
  /** Stands after the words of a chip that opens a list in place of being chosen itself. */
  readonly opens?: LucideIcon;
  readonly onPress: () => void;
}

/** One of the choices over a list, on a line that scrolls. The chosen one is dark. */
export function Chip({ label, chosen, opens, onPress }: ChipProps) {
  const colours = useColours();
  const tone = chosen ? "raised" : "ink";
  return (
    <Pressable
      accessibilityRole={opens === undefined ? "radio" : "button"}
      accessibilityState={opens === undefined ? { checked: chosen } : { selected: chosen }}
      onPress={onPress}
      style={{ minHeight: TOUCH, justifyContent: "center" }}
    >
      {({ pressed }) => (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE.xs,
            paddingHorizontal: SPACE.m,
            paddingVertical: SPACE.s,
            borderRadius: TOUCH,
            backgroundColor: chosen ? colours.ink : pressed ? colours.lit : colours.raised,
          }}
        >
          <Words size="small" weight="medium" tone={tone}>
            {label}
          </Words>
          {opens === undefined ? null : <Icon icon={opens} tone={tone} before="small" />}
        </View>
      )}
    </Pressable>
  );
}
