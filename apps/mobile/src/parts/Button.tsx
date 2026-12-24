import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";
import { useBeside, useColours } from "../theme/look.tsx";
import { type Colours, CORNER, HAIRLINE, OFF, SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

type Kind = "main" | "plain" | "danger";

interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly kind?: Kind;
  /** A main button has one (DESIGN.md, Standing rules). */
  readonly icon?: LucideIcon;
  /** The icon points along the line, so it is turned round where that runs from right to left. */
  readonly pointing?: boolean;
  readonly full?: boolean;
  readonly disabled?: boolean;
  /** What it is about, for a screen reader, where the label alone does not say. */
  readonly hint?: string;
}

const TEXT: Readonly<Record<Kind, keyof Colours>> = {
  main: "onAccent",
  plain: "ink",
  danger: "danger",
};

/** A button as wide as its place, which grows in height with the phone's text size. */
export function Button(props: ButtonProps) {
  const {
    label,
    onPress,
    kind = "plain",
    icon,
    pointing = false,
    full = false,
    disabled = false,
    hint,
  } = props;
  const beside = useBeside();
  const colours = useColours();
  const main = kind === "main";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: beside,
        gap: SPACE.s,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: SPACE.l,
        paddingVertical: SPACE.s,
        borderRadius: CORNER.control,
        borderWidth: HAIRLINE,
        borderColor: main ? colours.accent : colours.lineStrong,
        backgroundColor: main ? colours.accent : pressed ? colours.lit : colours.raised,
        opacity: disabled ? OFF : main && pressed ? 0.8 : 1,
      })}
    >
      {icon === undefined ? null : <Icon icon={icon} tone={TEXT[kind]} {...{ pointing, full }} />}
      <Words weight="medium" tone={TEXT[kind]} centred>
        {label}
      </Words>
    </Pressable>
  );
}
