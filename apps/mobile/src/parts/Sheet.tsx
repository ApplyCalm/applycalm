import { type ReactNode, useEffect } from "react";
import { KeyboardAvoidingView, Modal, Platform, View } from "react-native";
import { landing, newNeeds } from "../phone.ts";
import { useColours, useShade } from "../theme/look.tsx";
import { CORNER, SPACE, WIDEST } from "../theme/tokens.ts";
import { Cover } from "./Cover.tsx";
import { useKeyboard } from "./use-keyboard.ts";
import { useWindowInsets } from "./window-insets.ts";

interface SheetProps {
  /** What it shows, by a name of its own, where one sheet shows one thing after another. */
  readonly shows?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

const IPHONE = Platform.OS === "ios";

/** Says that what a sheet shows came, moved with the keyboard or went. */
function Lands() {
  useEffect(() => {
    landing.landed();
    return landing.landed;
  }, []);
  return null;
}

/** What comes up at the bottom edge over a shaded screen, or over the keyboard for its search. */
export function Sheet({ shows, onClose, children }: SheetProps) {
  const colours = useColours();
  const shade = useShade();
  const { top, bottom } = useWindowInsets();
  // The keyboard moves the sheet, so the second press of a double one could land on a button.
  const { up } = useKeyboard();
  useEffect(() => newNeeds.hold(), []);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Lands key={`${shows ?? ""} ${up ? "up" : "down"}`} />
      <KeyboardAvoidingView
        behavior="padding"
        accessibilityViewIsModal
        // The second press of a double one is meant for what stood there before.
        onStartShouldSetResponderCapture={landing.holds}
        style={{ flex: 1, backgroundColor: shade }}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            paddingTop: top + SPACE.xl,
            // An iPhone's sheet covers the tab bar, whose names would show under it otherwise.
            paddingBottom: (IPHONE ? 0 : bottom) + SPACE.l,
            paddingHorizontal: SPACE.l,
          }}
        >
          <View
            style={{
              flexShrink: 1,
              width: "100%",
              maxWidth: WIDEST,
              alignSelf: "center",
              borderRadius: CORNER.card,
              backgroundColor: colours.raised,
              // A list at large text ends at the edge, and its rows have a ground of their own.
              overflow: "hidden",
            }}
          >
            {children}
          </View>
        </View>
      </KeyboardAvoidingView>
      <Cover />
    </Modal>
  );
}
