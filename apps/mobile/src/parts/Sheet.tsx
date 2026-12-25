import { type ReactNode, useEffect } from "react";
import { KeyboardAvoidingView, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { landing } from "../phone.ts";
import { useColours, useShade } from "../theme/look.tsx";
import { CORNER, HAIRLINE, SPACE, WIDEST } from "../theme/tokens.ts";
import { Cover } from "./Cover.tsx";

interface SheetProps {
  /** What it shows, by a name of its own, where one sheet shows one thing after another. */
  readonly shows?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** Says that what a sheet shows came, and later that it went. */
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
  const { top, bottom } = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Lands key={shows} />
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
