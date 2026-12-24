import { memo, useMemo, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { type GestureResponderEvent, Image, type LayoutChangeEvent, View } from "react-native";
import type { Finger } from "../../live/fingers.ts";
import { WHOLE } from "../../live/lie.ts";
import type { LivePage } from "../../live/live-page.ts";
import type { Frame, PageShown } from "../../live/page-shown.ts";
import { Spinner } from "../../parts/Spinner.tsx";
import { useColours } from "../../theme/look.tsx";
import { OFF } from "../../theme/tokens.ts";

/** Few enough bytes at a time for one call to take. */
const CHUNK = 8192;

function base64Of(bytes: Uint8Array): string {
  let text = "";
  for (let at = 0; at < bytes.length; at += CHUNK)
    text += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  return btoa(text);
}

interface DrawnProps {
  readonly frame: Frame;
  readonly page: LivePage;
}

/** One picture, as wide as its room. The next one is drawn over it before it leaves. */
const Drawn = memo(function Drawn({ frame: { key, picture }, page }: DrawnProps) {
  const uri = useMemo(() => `data:image/jpeg;base64,${base64Of(picture.jpeg)}`, [picture]);
  return (
    <Image
      source={{ uri }}
      fadeDuration={0}
      onLoad={() => page.drew(key)}
      onError={() => page.drew(key, true)}
      style={{
        position: "absolute",
        top: 0,
        start: 0,
        width: "100%",
        aspectRatio: picture.width / picture.height,
      }}
    />
  );
});

/** The fingers of `event` that are still on the picture, by their places in it. */
function fingersOf({ nativeEvent }: GestureResponderEvent, lifted: boolean): Finger[] {
  const gone = lifted ? nativeEvent.changedTouches.map(({ identifier }) => identifier) : [];
  return nativeEvent.touches
    .filter(({ identifier, target }) => target === nativeEvent.target && !gone.includes(identifier))
    .map(({ identifier, locationX, locationY }) => ({
      id: identifier,
      x: locationX,
      y: locationY,
    }));
}

/** A screen reader's double tap. Unanswered, it would press the middle of the page. */
const pressesNothing = () => undefined;

const OVER = { position: "absolute", top: 0, bottom: 0, start: 0, end: 0 } as const;

interface PagePictureProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  /** Whether the keyboard takes part of the picture's room, or is about to. */
  readonly typing: boolean;
}

/** The page as the computer shows it. */
export function PagePicture({ page, shown, typing }: PagePictureProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const { fingers } = page;
  const { zoom, x, y } = useSyncExternalStore(fingers.listen, fingers.lie, () => WHOLE);
  const { drawn, coming, old } = shown;
  const frames = [drawn, coming].filter((frame) => frame !== undefined);
  return (
    <View
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) => page.sized(layout, typing)}
      // A page has its own direction, so its picture does not turn round with the app.
      style={{ flex: 1, direction: "ltr", overflow: "hidden", backgroundColor: colours.sunken }}
    >
      <View
        pointerEvents="none"
        style={{
          width: "100%",
          height: "100%",
          opacity: old ? OFF : 1,
          transformOrigin: [0, 0, 0],
          transform: [{ translateX: x }, { translateY: y }, { scale: zoom }],
        }}
      >
        {frames.map((frame) => (
          <Drawn key={frame.key} {...{ frame, page }} />
        ))}
      </View>
      {drawn === undefined ? (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ ...OVER, justifyContent: "center" }}
        >
          <Spinner />
        </View>
      ) : null}
      <Fingertips
        {...{ fingers }}
        label={drawn === undefined ? t("live.loading") : t("live.picture")}
      />
    </View>
  );
}

interface FingertipsProps {
  readonly fingers: LivePage["fingers"];
  readonly label: string;
}

/**
 * Takes every finger on the picture, for `live/fingers.ts`, and gives the picture its name. It lies
 * on top, as Android tells a view nothing of a TalkBack finger that is on a child of it.
 */
function Fingertips({ fingers, label }: FingertipsProps) {
  const goes = (lifted: boolean) => (event: GestureResponderEvent) =>
    fingers.touches(fingersOf(event, lifted), event.nativeEvent.timestamp);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={pressesNothing}
      onAccessibilityTap={pressesNothing}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderStart={goes(false)}
      onResponderMove={goes(false)}
      onResponderEnd={goes(true)}
      onResponderTerminate={() => fingers.cancel()}
      style={OVER}
    />
  );
}
