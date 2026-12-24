import Check from "lucide-react-native/icons/check";
import { Pressable } from "react-native";
import { Icon } from "../parts/Icon.tsx";
import { Words } from "../parts/Words.tsx";
import { useColours } from "../theme/look.tsx";
import { SPACE, TOUCH } from "../theme/tokens.ts";

interface ChoiceProps {
  readonly label: string;
  readonly chosen: boolean;
  readonly onChoose: () => void;
}

/** One of several choices in a card. The chosen one carries a tick. */
export function Choice({ label, chosen, onChoose }: ChoiceProps) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      onPress={onChoose}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.m,
        backgroundColor: pressed ? colours.lit : colours.raised,
      })}
    >
      <Words fills weight={chosen ? "medium" : "regular"}>
        {label}
      </Words>
      {chosen ? <Icon icon={Check} tone="accent" /> : null}
    </Pressable>
  );
}
