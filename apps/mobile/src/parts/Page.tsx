import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColours } from "../theme/look.tsx";
import { SPACE, WIDEST } from "../theme/tokens.ts";

/** A screen under its title bar. It scrolls when the text is large. On an iPhone it moves over the keyboard, and
 * app.tsx makes the room on Android. */
export function Page({ children }: { readonly children: ReactNode }) {
  const colours = useColours();
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colours.surface }}
      contentContainerStyle={{
        width: "100%",
        maxWidth: WIDEST,
        alignSelf: "center",
        gap: SPACE.xl,
        paddingHorizontal: SPACE.l,
        paddingTop: SPACE.xl,
        paddingBottom: bottom + SPACE.xl,
      }}
    >
      {children}
    </ScrollView>
  );
}
