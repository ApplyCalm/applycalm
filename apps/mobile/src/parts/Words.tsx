import type { ReactNode } from "react";
import { PixelRatio, Text, type TextProps } from "react-native";
import { faceLanguage } from "../languages.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import {
  BELOW,
  type Colours,
  FACE,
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
}

/** Every text of the app, in the language's face and growing with the phone's own text size. */
export function Words(props: WordsProps) {
  const {
    size = "body",
    weight = "regular",
    tone = "ink",
    centred,
    heading,
    fills,
    struck,
    address,
    ...text
  } = props;
  const colours = useColours();
  const language = faceLanguage(props.children, useLanguage());
  const below = Math.ceil(SIZE[size] * BELOW[language] * PixelRatio.getFontScale());
  return (
    <Text
      {...(size === "title" ? { maxFontSizeMultiplier: MOST.title } : {})}
      {...text}
      {...(heading === true ? { accessibilityRole: "header" as const } : {})}
      style={{
        color: colours[tone],
        flexShrink: 1,
        ...(fills === true ? { flexGrow: 1 } : {}),
        fontFamily: FACE[language],
        fontSize: SIZE[size],
        fontWeight: WEIGHT[weight],
        lineHeight: Math.round(SIZE[size] * LINE_HEIGHT[language]),
        paddingBottom: below,
        marginBottom: -below,
        ...(struck === true ? { textDecorationLine: "line-through" as const } : {}),
        ...(address === true ? { writingDirection: "ltr" as const } : {}),
        textAlign: centred === true ? "center" : "start",
      }}
    />
  );
}
