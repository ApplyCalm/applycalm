import Plus from "lucide-react-native/icons/plus";
import { Pressable } from "react-native";
import { useColours } from "../theme/look.tsx";
import { OFF, SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface AddRowProps {
  readonly label: string;
  /** What it adds to, for a screen reader, where the label alone does not say. */
  readonly hint?: string;
  readonly off?: boolean;
  readonly onPress: () => void;
}

/** The last row of a card, which adds another one. */
export function AddRow({ label, hint, off = false, onPress }: AddRowProps) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.m,
        backgroundColor: pressed ? colours.lit : undefined,
        opacity: off ? OFF : 1,
      })}
    >
      <Icon icon={Plus} tone="link" />
      <Words tone="link" weight="strong">
        {label}
      </Words>
    </Pressable>
  );
}
