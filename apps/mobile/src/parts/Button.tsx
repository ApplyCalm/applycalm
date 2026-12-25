import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";
import { useBeside, useColours } from "../theme/look.tsx";
import { type Colours, CORNER, HAIRLINE, OFF, SPACE, TOUCH } from "../theme/tokens.ts";
import { Icon } from "./Icon.tsx";
import { Words } from "./Words.tsx";

/** A quiet one has no edge and stands at the start, under the text it is about. */
type Kind = "main" | "plain" | "quiet" | "danger";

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
  /** How far its label grows, in a bar that must leave room. Its icon then stays beside it. */
  readonly maxFontSizeMultiplier?: number;
}

const TEXT: Readonly<Record<Kind, keyof Colours>> = {
  main: "onAccent",
  plain: "ink",
  quiet: "ink",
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
    maxFontSizeMultiplier,
  } = props;
  const most = maxFontSizeMultiplier === undefined ? {} : { maxFontSizeMultiplier };
  const roomy = useBeside();
  const colours = useColours();
  const main = kind === "main";
  const quiet = kind === "quiet";
  const ground = main ? colours.accent : quiet ? "transparent" : colours.raised;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: maxFontSizeMultiplier === undefined ? roomy : "row",
        gap: SPACE.s,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: quiet ? SPACE.s : SPACE.l,
        paddingVertical: SPACE.s,
        borderRadius: CORNER.control,
        borderWidth: HAIRLINE,
        // Android draws the edge over the ground, which shows once both are half seen through.
        borderColor:
          main && !disabled ? colours.accent : main || quiet ? "transparent" : colours.lineStrong,
        ...(quiet ? { alignSelf: "flex-start" as const, marginStart: -SPACE.s } : {}),
        backgroundColor: pressed && !main ? colours.lit : ground,
        opacity: disabled ? OFF : main && pressed ? 0.8 : 1,
      })}
    >
      {icon === undefined ? null : (
        <Icon icon={icon} tone={TEXT[kind]} {...{ pointing, full }} {...most} />
      )}
      <Words weight="medium" tone={TEXT[kind]} centred {...most}>
        {label}
      </Words>
    </Pressable>
  );
}
