import { Children, type ReactNode } from "react";
import { View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, HAIRLINE, SPACE } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

interface CardProps {
  readonly title?: string;
  readonly children: ReactNode;
}

/** A group of rows on a raised ground with a hairline between them, under its own heading. */
export function Card({ title, children }: CardProps) {
  const colours = useColours();
  return (
    <View style={{ gap: SPACE.s }}>
      {title === undefined ? null : (
        <Words size="small" weight="medium" tone="inkMuted" heading>
          {title}
        </Words>
      )}
      <View
        style={{
          overflow: "hidden",
          borderRadius: CORNER.card,
          borderWidth: HAIRLINE,
          borderColor: colours.line,
          backgroundColor: colours.raised,
        }}
      >
        {Children.map(Children.toArray(children), (row, at) => (
          <View style={at === 0 ? {} : { borderTopWidth: HAIRLINE, borderTopColor: colours.line }}>
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}
