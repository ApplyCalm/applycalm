import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";

interface SheetFormProps {
  readonly buttons: ReactNode;
  readonly children: ReactNode;
}

/** A field in a sheet with what is said of it, over the buttons that stay in sight. */
export function SheetForm({ buttons, children }: SheetFormProps) {
  // Huge text leaves no room over fixed buttons, so they come after the text there.
  const roomy = useBeside() === "row";
  const under = (
    <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingTop: SPACE.m }}>{buttons}</View>
  );
  return (
    <>
      <ScrollView
        alwaysBounceVertical={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0, flexShrink: 1 }}
      >
        <View style={{ gap: SPACE.m, padding: SPACE.xl, paddingBottom: SPACE.s }}>{children}</View>
        {roomy ? null : under}
      </ScrollView>
      {roomy ? under : null}
    </>
  );
}
