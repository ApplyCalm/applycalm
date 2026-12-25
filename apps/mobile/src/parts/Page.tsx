import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  type ScrollViewProps,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE, MOST, SPACE, TOUCH, WIDEST } from "../theme/tokens.ts";
import { Fade } from "./Fade.tsx";
import { Outside } from "./Outside.tsx";
import { liftOver } from "./over-keyboard.ts";
import { Words } from "./Words.tsx";

export type Shown = ComponentRef<typeof View>;
/** Moves the page until `part` stands over a keyboard whose top is at `keyboard`. */
export type Lift = (part: Shown, keyboard: number) => void;
export const LiftOver = createContext<Lift>(() => undefined);

/** Lets a part of the page ask for it, by where both stand in the window now. */
function useLift(frame: RefObject<Shown | null>) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsetRef = useRef(0);
  const askedRef = useRef<Parameters<Lift>>(undefined);
  const lift = useCallback<Lift>(
    (part, keyboard) => {
      askedRef.current = [part, keyboard];
      frame.current?.measureInWindow((_x, top) =>
        part.measureInWindow((_partX, partTop, _width, height) => {
          const by = liftOver(
            { top: partTop, bottom: partTop + height },
            { top, bottom: keyboard },
          );
          if (by > 0) scroll.current?.scrollTo({ y: offsetRef.current + by });
        }),
      );
    },
    [frame],
  );
  useEffect(() => {
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      askedRef.current = undefined;
    });
    return () => hidden.remove();
  }, []);
  // Android tells of its keyboard before the page gets shorter, and until then its end stops it.
  const resized = () => {
    if (askedRef.current !== undefined) lift(...askedRef.current);
  };
  return { scroll, offsetRef, lift, resized };
}

interface PageProps {
  /** The large title of a tab's first page, which has no bar of the phone's own over it. */
  readonly large?: string;
  /** What stays under the title bar while the rest scrolls. */
  readonly pinned?: ReactNode;
  /** What stays at the bottom edge while the rest scrolls behind it. */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}

const IPHONE = Platform.OS === "ios";
const IN_THE_MIDDLE = { width: "100%", maxWidth: WIDEST, alignSelf: "center" } as const;

/** The bar a tab's first page has once its large title has scrolled away, unless a notice stands
 * there. It lies over the page, and a press on it reaches no row behind it. */
function SmallTitle({ children }: { readonly children: string }) {
  const colours = useColours();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: "absolute",
        // Over the line under the notice's place.
        top: -HAIRLINE,
        start: 0,
        end: 0,
        minHeight: TOUCH,
        justifyContent: "center",
        paddingHorizontal: SPACE.l,
        borderBottomWidth: HAIRLINE,
        borderBottomColor: colours.line,
        backgroundColor: colours.sunken,
      }}
    >
      <Words weight="strong" centred numberOfLines={1} maxFontSizeMultiplier={MOST.bar}>
        {children}
      </Words>
    </View>
  );
}

interface LargeTitleProps {
  readonly children: string;
  readonly onHeight: (height: number) => void;
}

/** The large title of a page, which scrolls away with it. */
function LargeTitle({ children, onHeight }: LargeTitleProps) {
  return (
    <View onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}>
      <Outside>
        <Words size="large" weight="bold" heading>
          {children}
        </Words>
      </Outside>
    </View>
  );
}

function Footer({ children }: { readonly children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      style={{
        ...IN_THE_MIDDLE,
        paddingHorizontal: SPACE.l,
        paddingTop: SPACE.s,
        paddingBottom: bottom + SPACE.l,
      }}
    >
      {children}
    </View>
  );
}

interface ScrollProps extends Pick<ScrollViewProps, "onScroll" | "onLayout"> {
  readonly ref: Ref<ComponentRef<typeof ScrollView>>;
  /** The page of a tab, under its large title. */
  readonly large: boolean;
  /** Something else stands at the bottom edge. */
  readonly over: boolean;
  readonly children: ReactNode;
}

/** The part of a page that scrolls. */
function Scroll({ ref, onScroll, onLayout, large, over, children }: ScrollProps) {
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView
      ref={ref}
      // The keyboard of a page that lies over a tab's first page would move that page's list.
      automaticallyAdjustKeyboardInsets={!large}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      // From 17 on, Android drops the last event, which says that the page is back at its top.
      scrollEventThrottle={16}
      onScroll={onScroll}
      onLayout={onLayout}
      contentContainerStyle={{
        ...IN_THE_MIDDLE,
        gap: SPACE.l,
        paddingHorizontal: SPACE.l,
        paddingTop: large ? SPACE.s : SPACE.l,
        // An iPhone adds the room of its edge and of the tab bar by itself.
        paddingBottom: (IPHONE || over ? 0 : bottom) + SPACE.xl,
      }}
    >
      {children}
    </ScrollView>
  );
}

/** A screen under its title bar. It scrolls when the text is large. On an iPhone it moves over the
 * keyboard, and app.tsx makes the room on Android. */
export function Page({ large, pinned, footer, children }: PageProps) {
  const colours = useColours();
  const { top } = useSafeAreaInsets();
  const [offset, setOffset] = useState<"top" | "scrolled" | "past">("top");
  const [notice, setNotice] = useState(false);
  const frame = useRef<Shown>(null);
  const titleRef = useRef(0);
  const { scroll, offsetRef, lift, resized } = useLift(frame);
  const measured = (height: number) => {
    titleRef.current = height;
  };
  const follow = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = nativeEvent.contentOffset;
    offsetRef.current = y;
    setOffset(y <= 0 ? "top" : y < titleRef.current ? "scrolled" : "past");
  };
  const over = footer !== undefined;
  return (
    <View style={{ flex: 1, backgroundColor: colours.sunken }}>
      {large === undefined ? null : <View style={{ height: top }} />}
      <View onLayout={({ nativeEvent }) => setNotice(nativeEvent.layout.height > 0)}>{pinned}</View>
      {/* Without this line, text that scrolls under the bar looks cut off. */}
      <View
        ref={frame}
        collapsable={false}
        style={{
          height: HAIRLINE,
          backgroundColor: offset === "top" ? undefined : colours.line,
        }}
      />
      <View style={{ flex: 1 }}>
        <Scroll
          ref={scroll}
          onScroll={follow}
          onLayout={resized}
          large={large !== undefined}
          over={over}
        >
          <LiftOver value={lift}>
            {large === undefined ? null : <LargeTitle onHeight={measured}>{large}</LargeTitle>}
            {children}
          </LiftOver>
        </Scroll>
        {over ? <Fade height={SPACE.xl} /> : null}
        {large === undefined || offset !== "past" || notice ? null : (
          <SmallTitle>{large}</SmallTitle>
        )}
      </View>
      {over ? <Footer>{footer}</Footer> : null}
    </View>
  );
}
