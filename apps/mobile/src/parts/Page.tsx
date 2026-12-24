import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useRef,
  useState,
} from "react";
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE, SPACE, WIDEST } from "../theme/tokens.ts";
import { liftOver } from "./over-keyboard.ts";

export type Shown = ComponentRef<typeof View>;
/** Moves the page until `part` stands over a keyboard whose top is at `keyboard`. */
export type Lift = (part: Shown, keyboard: number) => void;
export const LiftOver = createContext<Lift>(() => undefined);

/** Lets a part of the page ask for it, by where both stand in the window now. */
function useLift(frame: RefObject<Shown | null>) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsetRef = useRef(0);
  const lift = useCallback<Lift>(
    (part, keyboard) =>
      frame.current?.measureInWindow((_x, top) =>
        part.measureInWindow((_partX, partTop, _width, height) => {
          const by = liftOver(
            { top: partTop, bottom: partTop + height },
            { top, bottom: keyboard },
          );
          if (by > 0) scroll.current?.scrollTo({ y: offsetRef.current + by });
        }),
      ),
    [frame],
  );
  return { scroll, offsetRef, lift };
}

interface PageProps {
  /** What stays under the title bar while the rest scrolls. */
  readonly pinned?: ReactNode;
  readonly children: ReactNode;
}

/** A screen under its title bar. It scrolls when the text is large. On an iPhone it moves over the
 * keyboard, and app.tsx makes the room on Android. */
export function Page({ pinned, children }: PageProps) {
  const colours = useColours();
  const { bottom } = useSafeAreaInsets();
  const [scrolled, setScrolled] = useState(false);
  const frame = useRef<Shown>(null);
  const { scroll, offsetRef, lift } = useLift(frame);
  const follow = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsetRef.current = nativeEvent.contentOffset.y;
    setScrolled(nativeEvent.contentOffset.y > 0);
  };
  return (
    <View style={{ flex: 1, backgroundColor: colours.surface }}>
      {pinned}
      {/* Without this line, text that scrolls under the bar looks cut off. */}
      <View
        ref={frame}
        collapsable={false}
        style={{ height: HAIRLINE, backgroundColor: scrolled ? colours.line : undefined }}
      />
      <ScrollView
        ref={scroll}
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={follow}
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
        <LiftOver value={lift}>{children}</LiftOver>
      </ScrollView>
    </View>
  );
}
