import type { ReactNode } from "react";
import { PixelRatio, Platform, Text, type TextProps } from "react-native";
import { faceLanguage } from "../languages.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import {
  BELOW,
  type Colours,
  LINE_HEIGHT,
  MOST,
  SIZE,
  type Size,
  WEIGHT,
} from "../theme/tokens.ts";

export interface WordsProps extends Pick<
  TextProps,
  | "accessibilityLabel"
  | "accessibilityLiveRegion"
  | "adjustsFontSizeToFit"
  | "maxFontSizeMultiplier"
  | "numberOfLines"
  | "selectable"
> {
  readonly children: ReactNode;
  readonly size?: Size;
  readonly weight?: keyof typeof WEIGHT;
  readonly tone?: keyof Colours;
  readonly centred?: boolean;
  /** A heading a screen reader can jump to. */
  readonly heading?: boolean;
  /** An address of a site, which is read from left to right in every language. */
  readonly address?: boolean;
  /** A line that goes away, struck through. */
  readonly struck?: boolean;
  /** Takes the room beside other parts of its row, and no more. */
  readonly fills?: boolean;
  /** A number in front of a line: every digit is as wide, so the lines after them start level. */
  readonly level?: boolean;
}

/** How far the two largest sizes grow. The others grow as far as the phone's own text does. */
const mostOf = (size: Size) =>
  size === "title" || size === "large" ? { maxFontSizeMultiplier: MOST[size] } : {};

/** The part of its height a line keeps. Android lets it grow on where the text itself stops. */
function lineShare(most: number | null | undefined): number {
  if (Platform.OS !== "android" || typeof most !== "number") return 1;
  return Math.min(1, most / PixelRatio.getFontScale());
}

/** Every text of the app, in the phone's own typeface and growing with its text size. */
export function Words(props: WordsProps) {
  const {
    size = "body",
    weight = "regular",
    tone = "ink",
    centred,
    heading,
    fills,
    level,
    struck,
    address,
    ...text
  } = props;
  const colours = useColours();
  const language = faceLanguage(props.children, useLanguage());
  const limits = { ...mostOf(size), ...text };
  const below = Math.ceil(SIZE[size] * BELOW[language] * PixelRatio.getFontScale());
  return (
    <Text
      {...limits}
      {...(heading === true ? { accessibilityRole: "header" as const } : {})}
      style={{
        color: colours[tone],
        flexShrink: 1,
        ...(fills === true ? { flexGrow: 1 } : {}),
        fontSize: SIZE[size],
        ...(level === true ? { fontVariant: ["tabular-nums" as const] } : {}),
        fontWeight: WEIGHT[weight],
        lineHeight: Math.round(
          SIZE[size] * LINE_HEIGHT[language] * lineShare(limits.maxFontSizeMultiplier),
        ),
        paddingBottom: below,
        marginBottom: -below,
        ...(struck === true ? { textDecorationLine: "line-through" as const } : {}),
        ...(address === true ? { writingDirection: "ltr" as const } : {}),
        textAlign: centred === true ? "center" : "start",
      }}
    />
  );
}
