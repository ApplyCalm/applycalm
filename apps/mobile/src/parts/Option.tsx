import type { LucideIcon } from "lucide-react-native";
import { Pressable, View } from "react-native";
import type { Direction } from "../languages.ts";
import { useColours } from "../theme/look.tsx";
import { CORNER, EDGE, OFF, SPACE, SWITCH, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

interface OptionProps {
  readonly label: string;
  /** Quiet words under it, which say more of the choice. */
  readonly note?: string | undefined;
  readonly chosen: boolean;
  readonly disabled?: boolean;
  /** Read from left to right in every language, as an email and a phone number are. */
  readonly address?: boolean;
  /** Takes the circle's place on a choice that opens a field. */
  readonly icon?: LucideIcon;
  /** The side its line starts at, where its words are in another language than the app. */
  readonly direction?: Direction | undefined;
  readonly onChoose: () => void;
}

function Circle({ chosen }: { readonly chosen: boolean }) {
  const colours = useColours();
  return (
    <View
      style={{
        width: SWITCH.circle,
        height: SWITCH.circle,
        borderRadius: SWITCH.circle,
        borderWidth: chosen ? SWITCH.ring : EDGE,
        borderColor: chosen ? colours.action : colours.lineStrong,
        backgroundColor: chosen ? colours.onAction : undefined,
      }}
    />
  );
}

/** One of a few answers inside a card, on a ground of its own. The chosen one has a blue edge. */
export function Option(props: OptionProps) {
  const { label, note, chosen, disabled = false, icon, direction, onChoose } = props;
  const { address = false } = props;
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen, disabled }}
      disabled={disabled}
      onPress={onChoose}
      style={({ pressed }) => ({
        ...(direction === undefined ? {} : { direction }),
        minHeight: TOUCH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.m,
        paddingHorizontal: SPACE.m,
        paddingVertical: SPACE.m,
        borderRadius: CORNER.control,
        borderWidth: EDGE,
        borderColor: chosen ? colours.action : pressed ? colours.lit : colours.sunken,
        backgroundColor: pressed ? colours.lit : colours.sunken,
        opacity: disabled ? OFF : 1,
      })}
    >
      {icon === undefined ? (
        <Circle chosen={chosen} />
      ) : (
        <View style={{ minWidth: SWITCH.circle, alignItems: "center" }}>
          <Icon icon={icon} />
        </View>
      )}
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <Words address={address} weight={chosen ? "medium" : "regular"}>
          {label}
        </Words>
        {note === undefined ? null : (
          <Words size="small" tone="inkMuted">
            {note}
          </Words>
        )}
      </View>
    </Pressable>
  );
}
