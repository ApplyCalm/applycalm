import Check from "lucide-react-native/icons/check";
import { View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, EDGE, SWITCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";

/** The box of a row that can be ticked, which the whole row takes the press for. */
export function Tick({ on }: { readonly on: boolean }) {
  const colours = useColours();
  return (
    <View
      style={{
        minWidth: SWITCH.circle,
        minHeight: SWITCH.circle,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: CORNER.chip,
        borderWidth: on ? 0 : EDGE,
        borderColor: colours.lineStrong,
        backgroundColor: on ? colours.action : undefined,
      }}
    >
      {on ? <Icon icon={Check} tone="onAction" grows={false} /> : null}
    </View>
  );
}
