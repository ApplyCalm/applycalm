import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";
import { useBeside, useColours } from "../theme/look.tsx";
import { type Colours, CORNER, HAIRLINE, SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

type Kind = "main" | "plain" | "danger";

interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly kind?: Kind;
  /** A main button has one (DESIGN.md, Standing rules). */
  readonly icon?: LucideIcon;
  readonly disabled?: boolean;
}

const TEXT: Readonly<Record<Kind, keyof Colours>> = {
  main: "onAccent",
  plain: "ink",
  danger: "danger",
};

/** A button as wide as its place, which grows in height with the phone's text size. */
export function Button({ label, onPress, kind = "plain", icon, disabled = false }: ButtonProps) {
  const beside = useBeside();
  const colours = useColours();
  const main = kind === "main";
  return (
    <Pressable
      accessibilityRole="button"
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
        opacity: disabled ? 0.45 : main && pressed ? 0.8 : 1,
      })}
    >
      {icon === undefined ? null : <Icon icon={icon} tone={TEXT[kind]} />}
      <Words weight="medium" tone={TEXT[kind]} centred>
        {label}
      </Words>
    </Pressable>
  );
}
