// The page of the other computer before the person: its newest picture, and the mouse and the keys
// that go to it. The keys go there while it has the focus. Shift and Tab, and Escape, leave it.
import { WHOLE } from "@applycalm/core/phone-side/live/lie";
import type { Point } from "@applycalm/core/phone-side/live/lie";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { FOCUS, Icon } from "@applycalm/ui";
import { LoaderCircle } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";
import { heldOn, keyOf, roomsOf } from "./keys.ts";
import { PageField } from "./PageField.tsx";
import { PageList } from "./PageList.tsx";
import { usePicture } from "./use-picture.ts";
import { usePointer } from "./use-pointer.ts";

/** A window that is still being resized would else change the page's size at each step. */
const RESIZED_MS = 120;

interface PageStageProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  readonly computer: string;
  readonly stage: RefObject<HTMLDivElement | null>;
  /** Escape, with nothing to type in, which leaves the page for the buttons over it. */
  readonly onLeave: () => void;
}

const sizeOf = ({ clientWidth: width, clientHeight: height }: HTMLElement) => ({ width, height });

/** Tells the other computer how large its page can be here, at once and as a change of that ends.
 * The picture may take less of it, and the mouse needs to know how much. */
function useRoom(page: LivePage, stage: PageStageProps["stage"]): RefObject<HTMLDivElement | null> {
  const room = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [whole, taken] = [room.current, stage.current];
    if (whole === null || taken === null) return undefined;
    const draws = () => page.sized(sizeOf(taken), true);
    const tell = () => {
      page.sized(sizeOf(whole));
      draws();
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sizes = new ResizeObserver(() => {
      draws();
      clearTimeout(timer);
      timer = setTimeout(tell, RESIZED_MS);
    });
    tell();
    sizes.observe(whole);
    sizes.observe(taken);
    return () => {
      clearTimeout(timer);
      sizes.disconnect();
    };
  }, [page, stage]);
  return room;
}

/** Gives the page the focus once what had it over the page is gone, as its field or its list. */
function useFocusBack(stage: PageStageProps["stage"], over: boolean): void {
  useEffect(() => {
    if (!over) return undefined;
    const page = stage.current;
    return () => {
      if (document.activeElement === document.body) page?.focus({ preventScroll: true });
    };
  }, [stage, over]);
}

/** The keys of the page, in its own field or without one. */
function useKeys({ page, shown, onLeave }: Omit<PageStageProps, "computer" | "stage">) {
  return (event: KeyboardEvent<HTMLElement>) => {
    // A key that is part of writing a word belongs to the system's own way to write it.
    if (event.nativeEvent.isComposing) return;
    const rooms = roomsOf(event);
    const key = keyOf(event);
    const { clientWidth: width, clientHeight: height } = event.currentTarget;
    if (rooms !== undefined)
      page.fingers.wheel({ x: width / 2, y: height / 2 }, { x: 0, y: rooms * height });
    else if (heldOn(event)) event.preventDefault();
    // Without the page, Tab goes on through the app.
    else if (key !== undefined && (shown.yours || key !== "Tab")) page.keys(key);
    else if (event.key === "Escape") {
      if (shown.typing === undefined) onLeave();
      else page.stopsTyping();
    } else return;
    event.preventDefault();
  };
}

function Loading() {
  const { t } = useTranslation();
  return (
    <span className="absolute inset-0 grid place-items-center">
      <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
      <span className="sr-only">{t("other.page.loading")}</span>
    </span>
  );
}

/** The picture as it lies in its room. A page has its own direction, so it does not turn round. */
function Picture({ page, shown }: Pick<PageStageProps, "page" | "shown">) {
  const { fingers } = page;
  const { zoom, x, y } = useSyncExternalStore(fingers.listen, fingers.lie, () => WHOLE);
  const canvas = usePicture(page, shown);
  const { drawn, old } = shown;
  return (
    <canvas
      ref={canvas}
      hidden={drawn === undefined}
      aria-hidden
      className={`pointer-events-none w-full ${old ? "opacity-50" : ""}`}
      style={{
        transformOrigin: "0 0",
        transform: `translate(${x}px, ${y}px) scale(${zoom})`,
        ...(drawn && { aspectRatio: `${drawn.picture.width} / ${drawn.picture.height}` }),
      }}
    />
  );
}

export function PageStage({ page, shown, computer, stage, onLeave }: PageStageProps) {
  const { t } = useTranslation();
  const { drawn, typing, secret, list } = shown;
  const [at, setAt] = useState<Point>({ x: 0, y: 0 });
  const room = useRoom(page, stage);
  useFocusBack(stage, typing !== undefined || list !== undefined);
  const pointer = usePointer(page.fingers, setAt);
  const onKeyDown = useKeys({ page, shown, onLeave });
  return (
    <div ref={room} data-part="page-room" dir="ltr" className="flex min-h-0 flex-1 bg-sunken">
      {/* The other computer may show its page in less room than this. Enlarged, it would blur. */}
      <div
        className="relative mx-auto flex min-w-0 flex-1"
        style={{ maxWidth: drawn?.picture.width, maxHeight: drawn?.picture.height }}
      >
        <div
          ref={stage}
          data-part="other-page"
          // The page's own keys go to it, and a screen reader keeps none of them for itself.
          role="application"
          aria-label={t("other.page.picture", { computer })}
          aria-busy={drawn === undefined}
          tabIndex={0}
          className={`relative min-w-0 flex-1 touch-none overflow-clip select-none ${FOCUS} -outline-offset-2!`}
          {...pointer}
          // The field of the page keeps the focus while the person clicks on in the page.
          onMouseDown={(event) => {
            pointer.onMouseDown(event);
            if (typing !== undefined) event.preventDefault();
          }}
          onKeyDown={onKeyDown}
        >
          <Picture page={page} shown={shown} />
          {drawn === undefined ? <Loading /> : null}
          {typing === undefined ? null : (
            <PageField key={String(secret)} {...{ page, typing, secret, at, stage }} />
          )}
        </div>
        {/* Beside the page, as what is pressed in the list would else go to the page too. */}
        {list === undefined ? null : <PageList key={list.id} {...{ page, list, at, computer }} />}
      </div>
    </div>
  );
}
