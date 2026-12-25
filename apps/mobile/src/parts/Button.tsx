import { Pressable } from "react-native";
import { useColours } from "../theme/look.tsx";
import { type Colours, CORNER, OFF, PRESSED, SPACE, TOUCH } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

/** A quiet one has no ground and stands at the start, under the text it is about. */
type Kind = "main" | "plain" | "quiet" | "danger";

interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly kind?: Kind;
  readonly disabled?: boolean;
  /** What it is about, for a screen reader, where the label alone does not say. */
  readonly hint?: string;
  /** How far its label grows, in a bar that must leave room. */
  readonly maxFontSizeMultiplier?: number;
}

const TEXT: Readonly<Record<Kind, keyof Colours>> = {
  main: "onAction",
  plain: "ink",
  quiet: "link",
  danger: "danger",
};

/** A button as wide as its place, which grows in height with the phone's text size. */
export function Button(props: ButtonProps) {
  const { label, onPress, kind = "plain", disabled = false, hint, maxFontSizeMultiplier } = props;
  const most = maxFontSizeMultiplier === undefined ? {} : { maxFontSizeMultiplier };
  const colours = useColours();
  const quiet = kind === "quiet";
  const ground = kind === "main" ? colours.action : quiet ? "transparent" : colours.lit;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: quiet ? SPACE.s : SPACE.l,
        paddingVertical: SPACE.m,
        borderRadius: CORNER.control,
        ...(quiet ? { alignSelf: "flex-start" as const, marginStart: -SPACE.s } : {}),
        backgroundColor: ground,
        opacity: disabled ? OFF : pressed ? PRESSED : 1,
      })}
    >
      <Words weight="strong" tone={TEXT[kind]} centred {...most}>
        {label}
      </Words>
    </Pressable>
  );
}
