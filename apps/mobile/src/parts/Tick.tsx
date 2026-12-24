import Check from "lucide-react-native/icons/check";
import { Pressable, View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, HAIRLINE, ICON, OFF, SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface TickProps {
  readonly label: string;
  readonly ticked: boolean;
  readonly disabled?: boolean;
  readonly onTick: (ticked: boolean) => void;
}

/** A box to tick, with its words. The whole row takes the press. */
export function Tick({ label, ticked, disabled = false, onTick }: TickProps) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked, disabled }}
      disabled={disabled}
      onPress={() => onTick(!ticked)}
      style={{
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        opacity: disabled ? OFF : 1,
      }}
    >
      <View
        style={{
          minWidth: ICON.alone,
          minHeight: ICON.alone,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: CORNER.chip,
          borderWidth: HAIRLINE,
          borderColor: ticked ? colours.accent : colours.lineStrong,
          backgroundColor: ticked ? colours.accent : colours.raised,
        }}
      >
        {ticked ? <Icon icon={Check} tone="onAccent" /> : null}
      </View>
      <Words fills>{label}</Words>
    </Pressable>
  );
}
