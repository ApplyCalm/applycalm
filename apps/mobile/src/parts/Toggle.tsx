import { Pressable, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, OFF, SIDE, SPACE, SWITCH, TOUCH } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

interface ToggleProps {
  readonly label: string;
  readonly on: boolean;
  readonly disabled?: boolean;
  /** What it is about, for a screen reader, where the label alone does not say. */
  readonly hint?: string;
  /** The name of what stands under it, as a row's is in a list. */
  readonly strong?: boolean;
  /** Read from left to right in every language, as a link is. */
  readonly address?: boolean;
  /** Takes the room beside other parts of its row. */
  readonly fills?: boolean;
  readonly onTurn: (on: boolean) => void;
}

/** A switch behind its words. The whole row takes the press. */
export function Toggle(props: ToggleProps) {
  const { label, on, disabled = false, hint, strong = false, fills = false, onTurn } = props;
  const { address = false } = props;
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={() => onTurn(!on)}
      style={({ pressed }) => ({
        ...(fills ? { flexGrow: 1, flexShrink: 1 } : {}),
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        borderRadius: CORNER.control,
        backgroundColor: pressed ? colours.lit : undefined,
        opacity: disabled ? OFF : 1,
      })}
    >
      <Words fills address={address} weight={strong ? "strong" : "regular"}>
        {label}
      </Words>
      <View
        style={{
          width: SWITCH.width,
          padding: SWITCH.edge,
          alignItems: on ? "flex-end" : "flex-start",
          borderRadius: SWITCH.width,
          backgroundColor: on ? colours.action : colours.lineStrong,
        }}
      >
        <View
          style={{
            width: SIDE.step,
            height: SIDE.step,
            borderRadius: SIDE.step,
            backgroundColor: colours.onAction,
          }}
        />
      </View>
    </Pressable>
  );
}
