import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import type { CvPages, PagesShown } from "@applycalm/core/phone-side/cv-pages";
import type { Shown } from "../../parts/Page.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { PdfPage } from "./PdfPage.tsx";
import { useZoom } from "./use-zoom.ts";
import { pageAt, pagesIn, placed, toggled } from "./zoom.ts";
import { ZoomBar } from "./ZoomBar.tsx";

const DOUBLE_TAP_MS = 300;

interface Size {
  readonly width: number;
  readonly height: number;
}

type Zoomed = ReturnType<typeof useZoom>;

/** A second tap that comes soon after the first goes close to the page there, or back. */
function useDoubleTap({ zoom, zoomTo }: Zoomed) {
  const frame = useRef<Shown>(null);
  const lastRef = useRef(0);
  const tap = ({ nativeEvent: { timestamp, pageX, pageY } }: GestureResponderEvent) => {
    const double = timestamp - lastRef.current < DOUBLE_TAP_MS;
    lastRef.current = double ? 0 : timestamp;
    if (double)
      frame.current?.measureInWindow((left, top) =>
        zoomTo(toggled(zoom), { x: pageX - left, y: pageY - top }),
      );
  };
  return { frame, tap };
}

interface ScrolledProps {
  readonly zoomed: Zoomed;
  readonly width: number;
  readonly children: ReactNode;
}

/** The pages move along the line and down, each in a scroll view of its own: only an iPhone has
 * one for both. */
function Scrolled({ zoomed, width, children }: ScrolledProps) {
  const { along, down, moved, settle } = zoomed;
  return (
    <ScrollView
      ref={along}
      horizontal
      bounces={false}
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={32}
      onScroll={({ nativeEvent }) => moved({ x: nativeEvent.contentOffset.x })}
      onContentSizeChange={settle}
    >
      <ScrollView
        ref={down}
        style={{ width }}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => moved({ y: nativeEvent.contentOffset.y })}
        onContentSizeChange={settle}
      >
        {children}
      </ScrollView>
    </ScrollView>
  );
}

/** Where the pages stand, and which ones are near the view. Those in it are asked for. */
function useLaid({ pages, shown, ready }: SheetsProps, view: Size, { zoom, top }: Zoomed) {
  const { count = 1, pictures } = shown;
  const shapes = useMemo(
    () => new Map([...pictures].map(([at, { width, height }]) => [at, height / width])),
    [pictures],
  );
  const laid = placed(count, shapes, { width: view.width, zoom });
  const end = top + view.height;
  const seen = view.height === 0 ? "" : pagesIn(laid.pages, top, end).join(" ");
  useEffect(() => {
    if (ready && seen !== "") pages.want(seen.split(" ").map(Number));
  }, [pages, ready, seen]);
  return {
    ...laid,
    near: pagesIn(laid.pages, top - view.height, end + view.height),
    at: pageAt(laid.pages, top + view.height / 2),
  };
}

interface SheetsProps {
  readonly pages: CvPages;
  readonly shown: PagesShown;
  /** The computer can be asked for a page now. */
  readonly ready: boolean;
  /** The lines of the pages begin at the right. */
  readonly fromRight: boolean;
}

/** The pages under one another, whole at first, which the person scrolls and zooms. */
export function Sheets(props: SheetsProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const { pages, shown } = props;
  const { count = 1, pictures, failed, more } = shown;
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  const zoomed = useZoom();
  const { zoom, zoomTo } = zoomed;
  const laid = useLaid(props, view, zoomed);
  const { frame, tap } = useDoubleTap(zoomed);
  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
    setView({ width: layout.width, height: layout.height });
  return (
    <>
      {/* A page reads the same in every language, so its sides do not turn round. */}
      <View
        ref={frame}
        collapsable={false}
        onLayout={measure}
        style={{ flex: 1, direction: "ltr", backgroundColor: colours.sunken }}
      >
        <Scrolled zoomed={zoomed} width={view.width * zoom}>
          <Pressable accessible={false} onPress={tap} style={{ height: laid.height }}>
            {laid.pages.map((place) => (
              <PdfPage
                key={place.number}
                {...{ place, count }}
                picture={pictures.get(place.number)}
                near={laid.near.includes(place.number)}
                failed={failed.has(place.number)}
                onAgain={() => pages.again(place.number)}
              />
            ))}
          </Pressable>
          {more ? (
            <View style={{ width: view.width, padding: SPACE.l }}>
              <Words centred>{t("job.pages.more")}</Words>
            </View>
          ) : null}
        </Scrolled>
      </View>
      <ZoomBar
        at={laid.at}
        {...{ count, zoom }}
        // The corner a page is read from stays, so no line loses its first words.
        onZoom={(next) => zoomTo(next, { x: props.fromRight ? view.width : 0, y: 0 })}
      />
    </>
  );
}
