import type { LucideIcon } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { PRESSED, SIDE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";

interface RoundButtonProps {
  readonly icon: LucideIcon;
  /** What a screen reader says, as nothing else names it. */
  readonly label: string;
  readonly onPress: () => void;
}

/** The one main button of a page, on the line of its large title. */
export function RoundButton({ icon, label, onPress }: RoundButtonProps) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: TOUCH,
        height: TOUCH,
        alignItems: "flex-end",
        justifyContent: "center",
        opacity: pressed ? PRESSED : 1,
      })}
    >
      <View
        style={{
          width: SIDE.add,
          height: SIDE.add,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: SIDE.add,
          backgroundColor: colours.action,
        }}
      >
        <Icon icon={icon} tone="onAction" size="alone" grows={false} />
      </View>
    </Pressable>
  );
}
