import { Pressable, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, HAIRLINE, ICON, OFF, SPACE, TOUCH } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

interface ToggleProps {
  readonly label: string;
  readonly on: boolean;
  readonly disabled?: boolean;
  /** What it is about, for a screen reader, where the label alone does not say. */
  readonly hint?: string;
  readonly onTurn: (on: boolean) => void;
}

const THUMB = ICON.alone - SPACE.xs;

/** A switch behind its words. The whole row takes the press. */
export function Toggle({ label, on, disabled = false, hint, onTurn }: ToggleProps) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={() => onTurn(!on)}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexShrink: 1,
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        borderRadius: CORNER.control,
        backgroundColor: pressed ? colours.lit : undefined,
        opacity: disabled ? OFF : 1,
      })}
    >
      <Words fills>{label}</Words>
      <View
        style={{
          width: TOUCH,
          padding: SPACE.xs - HAIRLINE,
          alignItems: on ? "flex-end" : "flex-start",
          borderRadius: TOUCH,
          borderWidth: HAIRLINE,
          borderColor: on ? colours.accent : colours.lineStrong,
          backgroundColor: on ? colours.accent : colours.sunken,
        }}
      >
        <View
          style={{
            width: THUMB,
            height: THUMB,
            borderRadius: THUMB,
            backgroundColor: on ? colours.onAccent : colours.lineStrong,
          }}
        />
      </View>
    </Pressable>
  );
}
