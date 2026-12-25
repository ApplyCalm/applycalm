import { View } from "react-native";
import { SPACE } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

/** The name of a group, over its card and a little inside the card's corners. */
export function SectionTitle({ children }: { readonly children: string }) {
  return (
    <View style={{ paddingHorizontal: SPACE.xs }}>
      <Words size="small" weight="strong" tone="inkMuted" heading>
        {children}
      </Words>
    </View>
  );
}
