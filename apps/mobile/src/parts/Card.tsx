import type { ReactNode } from "react";
import { View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { CORNER, SPACE } from "../theme/tokens.ts";
import { Outside } from "./Outside.tsx";
import { Rows } from "./Rows.tsx";
import { SectionTitle } from "./SectionTitle.tsx";
import { Words } from "./Words.tsx";

interface CardProps {
  readonly title?: string;
  /** The card is one of a group that has a name of its own. */
  readonly within?: boolean;
  /** Quiet words under it, which say more of the whole card. */
  readonly note?: string;
  /** How what it chooses stands, before those words. */
  readonly stands?: ReactNode;
  /** Where the lines between its rows start. */
  readonly inset?: number;
  readonly children: ReactNode;
}

/** A group of rows on a raised ground with a hairline between them, under its own heading. */
export function Card(props: CardProps) {
  const { title, within = false, note, stands, inset = SPACE.l, children } = props;
  const colours = useColours();
  return (
    <View style={{ gap: SPACE.s }}>
      {title === undefined ? null : <SectionTitle within={within}>{title}</SectionTitle>}
      <View
        style={{
          overflow: "hidden",
          borderRadius: CORNER.card,
          backgroundColor: colours.raised,
        }}
      >
        <Rows inset={inset}>{children}</Rows>
      </View>
      {stands}
      {note === undefined ? null : (
        <Outside>
          <Words size="meta" tone="inkMuted">
            {note}
          </Words>
        </Outside>
      )}
    </View>
  );
}
