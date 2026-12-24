import Check from "lucide-react-native/icons/check";
import { Pressable, View } from "react-native";
import { Icon } from "../parts/Icon.tsx";
import { Words } from "../parts/Words.tsx";
import { useColours } from "../theme/look.tsx";
import { OFF, SPACE, TOUCH } from "../theme/tokens.ts";

interface ChoiceProps {
  readonly label: string;
  /** Quiet words under it, which say more of the choice. */
  readonly note?: string | undefined;
  readonly chosen: boolean;
  readonly disabled?: boolean;
  readonly onChoose: () => void;
}

/** One of several choices in a card. The chosen one carries a tick. */
export function Choice({ label, note, chosen, disabled = false, onChoose }: ChoiceProps) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen, disabled }}
      disabled={disabled}
      onPress={onChoose}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.m,
        backgroundColor: pressed ? colours.lit : colours.raised,
        opacity: disabled ? OFF : 1,
      })}
    >
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <Words weight={chosen ? "medium" : "regular"}>{label}</Words>
        {note === undefined ? null : (
          <Words size="small" tone="inkMuted">
            {note}
          </Words>
        )}
      </View>
      {chosen ? <Icon icon={Check} tone="accent" /> : null}
    </Pressable>
  );
}
