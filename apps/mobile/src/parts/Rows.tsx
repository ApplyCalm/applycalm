import { Children, type ReactNode } from "react";
import { View } from "react-native";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE } from "../theme/tokens.ts";

/** Rows with a hairline between them. */
export function Rows({ children }: { readonly children: ReactNode }) {
  const colours = useColours();
  return Children.map(Children.toArray(children), (row, at) => (
    <View style={at === 0 ? {} : { borderTopWidth: HAIRLINE, borderTopColor: colours.line }}>
      {row}
    </View>
  ));
}
