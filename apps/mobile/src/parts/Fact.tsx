import type { ReactNode } from "react";
import { View } from "react-native";
import { SPACE } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

/** A fact in a card, under its name. */
export function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <View accessible style={{ gap: SPACE.xs, padding: SPACE.l }}>
      <Words size="small" tone="inkMuted">
        {name}
      </Words>
      {children}
    </View>
  );
}
