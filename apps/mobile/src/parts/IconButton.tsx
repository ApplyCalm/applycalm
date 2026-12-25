import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, OFF, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";

interface IconButtonProps {
  readonly icon: LucideIcon;
  /** What a screen reader says, as nothing else names it. */
  readonly label: string;
  readonly hint?: string;
  /** The icon points along the line, as in parts/Button.tsx. */
  readonly pointing?: boolean;
  readonly disabled?: boolean;
  /** Gives up some of its width where a row has too little. */
  readonly shrinks?: boolean;
  readonly onPress: () => void;
}

/** A button of an icon alone, for what a line beside it makes clear. */
export function IconButton(props: IconButtonProps) {
  const { icon, label, hint, pointing = false, disabled = false, shrinks = false, onPress } = props;
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: TOUCH,
        flexShrink: shrinks ? 1 : 0,
        height: TOUCH,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: CORNER.control,
        backgroundColor: pressed ? colours.lit : undefined,
        opacity: disabled ? OFF : 1,
      })}
    >
      <Icon {...{ icon, pointing }} tone="ink" size="alone" grows={false} />
    </Pressable>
  );
}
