import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColours, useShade } from "../theme/look.tsx";
import { CORNER, HAIRLINE, SPACE, WIDEST } from "../theme/tokens.ts";

interface SheetProps {
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** What comes up at the bottom edge over a shaded screen, or over the keyboard for its search. */
export function Sheet({ onClose, children }: SheetProps) {
  const colours = useColours();
  const shade = useShade();
  const { top, bottom } = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        behavior="padding"
        accessibilityViewIsModal
        style={{ flex: 1, backgroundColor: shade }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            paddingTop: top + SPACE.xl,
            paddingBottom: bottom + SPACE.l,
            paddingHorizontal: SPACE.l,
          }}
        >
          <View
            style={{
              flexShrink: 1,
              width: "100%",
              maxWidth: WIDEST,
              alignSelf: "center",
              borderRadius: CORNER.sheet,
              borderWidth: HAIRLINE,
              borderColor: colours.lineStrong,
              backgroundColor: colours.raised,
            }}
          >
            {children}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
