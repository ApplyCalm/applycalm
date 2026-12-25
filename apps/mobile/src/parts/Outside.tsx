import type { ReactNode } from "react";
import { View } from "react-native";
import { SPACE } from "../theme/tokens.ts";

/** Words that stand on the page itself, a little inside the edges of the cards. */
export function Outside({ children }: { readonly children: ReactNode }) {
  return <View style={{ gap: SPACE.s, paddingHorizontal: SPACE.xs }}>{children}</View>;
}
