import { Children, type ReactNode } from "react";
import { View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE } from "../theme/tokens.ts";

interface RowsProps {
  /** Where the lines between them start, which is where the text of a row does. */
  readonly inset?: number;
  readonly children: ReactNode;
}

/** Rows with a hairline between them. */
export function Rows({ inset = 0, children }: RowsProps) {
  const colours = useColours();
  return Children.map(Children.toArray(children), (row, at) => (
    <>
      {at === 0 ? null : (
        <View style={{ height: HAIRLINE, marginStart: inset, backgroundColor: colours.line }} />
      )}
      {row}
    </>
  ));
}
