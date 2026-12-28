import { Pressable } from "react-native";
import { useColours } from "../theme/look.tsx";
import { type Colours, CORNER, OFF, PRESSED, SPACE, TOUCH } from "../theme/tokens.ts";
import { Spinner } from "./Spinner.tsx";
import { Words } from "./Words.tsx";

/** A quiet one has no ground and stands at the start, under the text it is about. A `text` one has
 * none either and stands in the middle, under the button it is second to. */
type Kind = "main" | "plain" | "quiet" | "text" | "danger";

interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly kind?: Kind;
  readonly disabled?: boolean;
  /** Its press is under way, which its label says. It takes no other one. */
  readonly busy?: boolean;
  /** What it is about, for a screen reader, where the label alone does not say. */
  readonly hint?: string;
  /** How far its label grows, in a bar that must leave room. */
  readonly maxFontSizeMultiplier?: number;
}

const TEXT: Readonly<Record<Kind, keyof Colours>> = {
  main: "onAction",
  plain: "ink",
  quiet: "link",
  text: "link",
  danger: "danger",
};

/** A button as wide as its place, which grows in height with the phone's text size. */
export function Button(props: ButtonProps) {
  const { label, onPress, kind = "plain", busy = false, hint, maxFontSizeMultiplier } = props;
  const disabled = busy || (props.disabled ?? false);
  const most = maxFontSizeMultiplier === undefined ? {} : { maxFontSizeMultiplier };
  const colours = useColours();
  const quiet = kind === "quiet";
  const ground =
    kind === "main" ? colours.action : quiet || kind === "text" ? undefined : colours.lit;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      // Without it Android fades the label a second time, on the faded ground.
      needsOffscreenAlphaCompositing
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        flexDirection: busy ? "row" : "column",
        gap: SPACE.s,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: quiet ? SPACE.s : SPACE.l,
        paddingVertical: SPACE.m,
        borderRadius: CORNER.control,
        ...(quiet ? { alignSelf: "flex-start" as const, marginStart: -SPACE.s } : {}),
        backgroundColor: ground,
        opacity: disabled && !busy ? OFF : pressed ? PRESSED : 1,
      })}
    >
      {busy ? <Spinner tone={TEXT[kind]} before="body" /> : null}
      <Words weight="strong" tone={TEXT[kind]} centred {...most}>
        {label}
      </Words>
    </Pressable>
  );
}
