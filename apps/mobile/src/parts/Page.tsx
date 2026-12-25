import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useRef,
  useState,
} from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  type ScrollViewProps,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeAreaView } from "react-native-screens/experimental";
import { isRightToLeft } from "../languages.ts";
import { useColours, useLanguage } from "../theme/look.tsx";
import { HAIRLINE, SPACE, TOUCH, WIDEST } from "../theme/tokens.ts";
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
  /** The large title of a tab's first page. An iPhone's own bar draws it, and the page on Android. */
  readonly large?: string;
  /** What stays under the title bar while the rest scrolls. */
  readonly pinned?: ReactNode;
  readonly children: ReactNode;
}

const IPHONE = Platform.OS === "ios";

/** The bar an Android page has once its large title has scrolled away, unless a notice stands there.
 * It lies over the page and takes no room of its own. */
function SmallTitle({ children }: { readonly children: string }) {
  const colours = useColours();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ height: 0, zIndex: 1 }}
    >
      <View
        style={{
          minHeight: TOUCH,
          justifyContent: "center",
          paddingHorizontal: SPACE.l,
          borderBottomWidth: HAIRLINE,
          borderBottomColor: colours.line,
          backgroundColor: colours.sunken,
        }}
      >
        <Words weight="strong" centred numberOfLines={1}>
          {children}
        </Words>
      </View>
    </View>
  );
}

interface LargeTitleProps {
  readonly children: string;
  readonly onHeight: (height: number) => void;
}

/** The large title of an Android page, which scrolls away with it. */
function LargeTitle({ children, onHeight }: LargeTitleProps) {
  return (
    <View onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}>
      <Words size="large" weight="bold" heading>
        {children}
      </Words>
    </View>
  );
}

interface UnderBarProps {
  readonly children: ReactNode;
  readonly onHeight: (height: number) => void;
}

/** What is pinned under a large title. An iPhone lays that bar over the page and shrinks it, so this
 * follows the bar's edge over the list. */
function UnderBar({ children, onHeight }: UnderBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", top: 0, start: 0, end: 0, zIndex: 1 }}
    >
      <SafeAreaView edges={{ top: true }} style={{ flex: 0 }}>
        <View onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}>{children}</View>
      </SafeAreaView>
    </View>
  );
}

interface ScrollProps extends Pick<ScrollViewProps, "onScroll"> {
  readonly ref?: Ref<ComponentRef<typeof ScrollView>>;
  /** Under the large title of an iPhone's bar: the height of what is pinned over its start. */
  readonly under?: number;
  readonly children: ReactNode;
}

/** The part of a page that scrolls. React Native mirrors a list that is read from right to left and
 * mirrors its content back. An iPhone draws the large title inside the list, where it would stay
 * mirrored, so under that title only the content has the direction. */
function Scroll({ ref, onScroll, under, children }: ScrollProps) {
  const { bottom } = useSafeAreaInsets();
  const turned = isRightToLeft(useLanguage());
  const underLarge = under !== undefined;
  return (
    <ScrollView
      ref={ref}
      style={underLarge ? { direction: "ltr" } : undefined}
      // The keyboard of a page that lies over a tab's first page would move that page's list.
      automaticallyAdjustKeyboardInsets={!underLarge}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      // From 17 on, Android drops the last event, which says that the page is back at its top.
      scrollEventThrottle={16}
      onScroll={onScroll}
      contentContainerStyle={{
        ...(underLarge ? { direction: turned ? "rtl" : "ltr" } : {}),
        width: "100%",
        maxWidth: WIDEST,
        alignSelf: "center",
        gap: SPACE.xl,
        paddingHorizontal: SPACE.l,
        paddingTop: (under ?? 0) + SPACE.l,
        // An iPhone adds the room of its edge and of the tab bar by itself.
        paddingBottom: (IPHONE ? 0 : bottom) + SPACE.xl,
      }}
    >
      {children}
    </ScrollView>
  );
}

/** The first page of a tab on an iPhone. Its bar shrinks the large title only for a list that is
 * the first view of the screen, with no view around it. */
function PageUnderLarge({ pinned, children }: Omit<PageProps, "large">) {
  const [height, setHeight] = useState(0);
  return (
    <>
      <Scroll under={height}>{children}</Scroll>
      <UnderBar onHeight={setHeight}>{pinned}</UnderBar>
    </>
  );
}

/** Any other page, and the first page of a tab on Android. */
function PlainPage({ large, pinned, children }: PageProps) {
  const colours = useColours();
  const { top } = useSafeAreaInsets();
  const [offset, setOffset] = useState<"top" | "scrolled" | "past">("top");
  const [notice, setNotice] = useState(false);
  const frame = useRef<Shown>(null);
  const titleRef = useRef(0);
  const { scroll, offsetRef, lift } = useLift(frame);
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
      <View onLayout={({ nativeEvent }) => setNotice(nativeEvent.layout.height > 0)}>{pinned}</View>
      {large === undefined || offset !== "past" || notice ? null : <SmallTitle>{large}</SmallTitle>}
      {/* Without this line, text that scrolls under the bar looks cut off. */}
      <View
        ref={frame}
        collapsable={false}
        style={{
          height: HAIRLINE,
          backgroundColor: offset === "top" ? undefined : colours.line,
        }}
      />
      <Scroll ref={scroll} onScroll={follow}>
        <LiftOver value={lift}>
          {large === undefined ? null : <LargeTitle onHeight={measured}>{large}</LargeTitle>}
          {children}
        </LiftOver>
      </Scroll>
    </View>
  );
}

/** A screen under its title bar. It scrolls when the text is large. On an iPhone it moves over the
 * keyboard, and app.tsx makes the room on Android. */
export function Page(props: PageProps) {
  return IPHONE && props.large !== undefined ? (
    <PageUnderLarge {...props} />
  ) : (
    <PlainPage {...props} />
  );
}
