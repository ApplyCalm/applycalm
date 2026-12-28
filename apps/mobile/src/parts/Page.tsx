import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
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
import { useBeside, useColours } from "../theme/look.tsx";
import { HAIRLINE, MOST, SPACE, TOUCH, WIDEST } from "../theme/tokens.ts";
import { Fade } from "./Fade.tsx";
import { Outside } from "./Outside.tsx";
import { liftOver, typedPart } from "./over-keyboard.ts";
import { Words } from "./Words.tsx";

export type Shown = ComponentRef<typeof View>;
type Part = RefObject<Shown | null>;
/** Which part of the page is typed in, which the page keeps over the keyboard. */
export const OverKeyboard = createContext(typedPart<Part>());

/** Moves the page by where the part, the page and the keyboard stand in the window now. */
function useLift(frame: Part) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsetRef = useRef(0);
  const [typed] = useState(typedPart<Part>);
  useEffect(() => {
    typed.movesBy(({ current: part }) => {
      const keyboard = Keyboard.metrics()?.screenY;
      if (part === null || keyboard === undefined) return;
      frame.current?.measureInWindow((_x, top) =>
        part.measureInWindow((_partX, partTop, _width, height) => {
          const by = liftOver(
            { top: partTop, bottom: partTop + height },
            { top, bottom: keyboard },
          );
          if (by > 0) scroll.current?.scrollTo({ y: offsetRef.current + by });
        }),
      );
    });
    typed.bringsBy(({ current: part }) => {
      if (part === null) return;
      frame.current?.measureInWindow((_x, top) =>
        part.measureInWindow((_partX, partTop) =>
          scroll.current?.scrollTo({ y: Math.max(0, offsetRef.current + partTop - top - SPACE.l) }),
        ),
      );
    });
    const shown = Keyboard.addListener("keyboardDidShow", typed.roomChanged);
    return () => shown.remove();
  }, [frame, typed]);
  return { scroll, offsetRef, typed };
}

interface PageProps {
  /** The large title of a tab's first page, which has no bar of the phone's own over it. */
  readonly large?: string;
  /** A button at the end of that title's line, which scrolls away with it. */
  readonly action?: ReactNode;
  /** What stays under the title bar while the rest scrolls. */
  readonly pinned?: ReactNode;
  /** It can say much, so at huge text it scrolls with the rest and leaves room for that. */
  readonly pinnedScrolls?: boolean;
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
  readonly action: ReactNode;
  readonly onHeight: (height: number) => void;
}

/** The large title of a page, which scrolls away with it. */
function LargeTitle({ children, action, onHeight }: LargeTitleProps) {
  return (
    <View
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
      style={{ flexDirection: "row", alignItems: "center", gap: SPACE.m }}
    >
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <Outside>
          {/* A long word would break in two at the largest text. */}
          <Words size="large" weight="bold" heading numberOfLines={1} adjustsFontSizeToFit>
            {children}
          </Words>
        </Outside>
      </View>
      {action}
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

interface LooseProps {
  /** The page, which goes to its top as the line grows, so that its first words are in view. */
  readonly scroll: RefObject<ComponentRef<typeof ScrollView> | null>;
  readonly children: ReactNode;
}

/** The pinned line of a page where it scrolls: from edge to edge, and no room while it says nothing. */
function Loose({ scroll, children }: LooseProps) {
  const heightRef = useRef(0);
  const [height, setHeight] = useState(0);
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.height > heightRef.current) scroll.current?.scrollTo({ y: 0 });
        heightRef.current = layout.height;
        setHeight(layout.height);
      }}
      style={{
        marginTop: -SPACE.l,
        marginHorizontal: -SPACE.l,
        marginBottom: height === 0 ? -SPACE.l : 0,
      }}
    >
      {children}
    </View>
  );
}

/** A screen under its title bar. It scrolls when the text is large. On an iPhone it moves over the
 * keyboard, and app.tsx makes the room on Android. */
export function Page(props: PageProps) {
  const { large, action, pinned, pinnedScrolls = false, footer, children } = props;
  const loose = useBeside() === "column" && pinnedScrolls;
  const colours = useColours();
  const { top } = useSafeAreaInsets();
  const [offset, setOffset] = useState<"top" | "scrolled" | "past">("top");
  const [notice, setNotice] = useState(false);
  const frame = useRef<Shown>(null);
  const titleRef = useRef(0);
  const { scroll, offsetRef, typed } = useLift(frame);
  const measured = (height: number) => {
    titleRef.current = height;
  };
  const follow = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = nativeEvent.contentOffset;
    offsetRef.current = y;
    setOffset(y <= 0 ? "top" : y < titleRef.current ? "scrolled" : "past");
  };
  return (
    <View style={{ flex: 1, backgroundColor: colours.sunken }}>
      {large === undefined ? null : <View style={{ height: top }} />}
      <View onLayout={({ nativeEvent }) => setNotice(nativeEvent.layout.height > 0)}>
        {loose ? null : pinned}
      </View>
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
          // Android tells of its keyboard before the page gets shorter, and its end stops it until then.
          onLayout={typed.roomChanged}
          large={large !== undefined}
          over={footer !== undefined}
        >
          <OverKeyboard value={typed}>
            {loose ? <Loose {...{ scroll }}>{pinned}</Loose> : null}
            {large === undefined ? null : (
              <LargeTitle action={action} onHeight={measured}>
                {large}
              </LargeTitle>
            )}
            {children}
          </OverKeyboard>
        </Scroll>
        {footer !== undefined ? <Fade height={SPACE.xl} /> : null}
        {large === undefined || offset !== "past" || notice ? null : (
          <SmallTitle>{large}</SmallTitle>
        )}
      </View>
      {footer !== undefined ? <Footer>{footer}</Footer> : null}
    </View>
  );
}
