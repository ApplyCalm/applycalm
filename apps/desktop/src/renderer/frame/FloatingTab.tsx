// The small view of the agent's tab while the person is on another page of the app, as T3 Code's
// floating preview (ThreadPreviewMiniPlayer.tsx). It is a picture: a click on it reaches no page.
import { GripVertical, PanelsTopLeft, X } from "lucide-react";
import { type PointerEvent, type RefObject, use, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CutText, FOCUS, Icon, IconButton } from "@applycalm/ui";
import type { FloatingPicture } from "../../shared/floating-tab.ts";
import { ChoicesContext } from "../choices.ts";
import {
  keptPlace,
  movedBy,
  type Place,
  placeIn,
  type Room,
  stepOf,
  widthIn,
} from "./floating-place.ts";
import { useFrameData } from "./frame-data.ts";

const PLACE = "applycalm.floating.place";

/** The page beside the sidebar, which the view lies over. */
function roomNow(): Room {
  const main = document.querySelector("main")?.getBoundingClientRect();
  const { innerWidth: width, innerHeight: height } = window;
  const rtl = document.documentElement.dir === "rtl";
  const start = main === undefined ? 0 : rtl ? width - main.right : main.left;
  return { width, height, start };
}

const sameRoom = (one: Room, other: Room) =>
  one.width === other.width && one.height === other.height && one.start === other.start;

/** The room the view has, measured again as the window or the page in it changes. */
function useRoom(): Room {
  const [room, setRoom] = useState(roomNow);
  useEffect(() => {
    let frame: number | undefined;
    const measure = () => {
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        setRoom((last) => {
          const next = roomNow();
          return sameRoom(last, next) ? last : next;
        });
      });
    };
    // The sidebar is hidden, shown and dragged, and each page has a <main> of its own.
    const changes = new MutationObserver(measure);
    changes.observe(document.body, { childList: true, subtree: true, attributeFilter: ["style"] });
    addEventListener("resize", measure);
    measure();
    return () => {
      changes.disconnect();
      removeEventListener("resize", measure);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, []);
  return room;
}

/** The pictures of `application`'s tab, the last one until the next is there. */
function usePicture(application: string): FloatingPicture | undefined {
  const [picture, setPicture] = useState<FloatingPicture>();
  useEffect(() => {
    const stop = window.applycalm.onFloatingPicture((next) => {
      if (next.application === application) setPicture(next);
    });
    void window.applycalm.watchFloating(application);
    return () => {
      stop();
      void window.applycalm.watchFloating(null);
    };
  }, [application]);
  return picture;
}

/** Where the person put the view, and what moves it: the pointer on the bar, or the arrow keys. */
function useMoves(height: number) {
  const room = useRoom();
  const [place, setPlace] = useState<Place>(() => keptPlace(localStorage.getItem(PLACE)));
  const held = useRef<{ x: number; y: number; from: Place }>(undefined);
  const moveTo = (from: Place, right: number, down: number) => {
    const rtl = document.documentElement.dir === "rtl";
    const next = placeIn(movedBy(from, right, down, rtl), room, height);
    localStorage.setItem(PLACE, JSON.stringify(next));
    setPlace(next);
  };
  const now = () => placeIn(place, room, height);
  return {
    room,
    place,
    step: (key: string): boolean => {
      const step = stepOf(key);
      if (step !== undefined) moveTo(now(), ...step);
      return step !== undefined;
    },
    drag: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        held.current = { x: event.clientX, y: event.clientY, from: now() };
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const { current } = held;
        if (current === undefined) return;
        moveTo(current.from, event.clientX - current.x, event.clientY - current.y);
      },
      onPointerUp: () => {
        held.current = undefined;
      },
      onLostPointerCapture: () => {
        held.current = undefined;
      },
    },
  };
}

interface ViewProps {
  readonly application: { readonly id: string; readonly role: string; readonly company: string };
  readonly onClose: () => void;
}

/** A press on a button of the bar begins no drag. */
const ownPress = (event: PointerEvent) => event.stopPropagation();

type BarProps = ViewProps & Pick<ReturnType<typeof useMoves>, "step" | "drag">;

/** The view's bar: which application it is of, what moves it, Open and Close. */
function Bar({ application: { id, role, company }, onClose, step, drag }: BarProps) {
  const { t } = useTranslation();
  return (
    <div
      className="flex h-9 shrink-0 cursor-grab touch-none items-center gap-1 ps-3 pe-1 select-none active:cursor-grabbing"
      {...drag}
    >
      <button
        type="button"
        aria-label={t("floating.move")}
        title={t("floating.move")}
        className={`-ms-1.5 grid size-7 shrink-0 cursor-pointer place-items-center rounded-control text-ink-muted ${FOCUS}`}
        onKeyDown={(event) => {
          if (step(event.key)) event.preventDefault();
        }}
      >
        <Icon icon={GripVertical} />
      </button>
      <p className="flex min-w-0 flex-1 items-baseline gap-1.5 text-small">
        <CutText text={role} className="font-medium" />
        {company === "" ? null : <CutText text={company} className="text-ink-muted" />}
      </p>
      <IconButton
        icon={PanelsTopLeft}
        pointing
        name={t("floating.open")}
        onPointerDown={ownPress}
        onClick={() => {
          location.hash = `#workspace/${id}`;
        }}
      />
      <IconButton icon={X} name={t("floating.close")} onPointerDown={ownPress} onClick={onClose} />
    </div>
  );
}

/** The height of the element of `view`, which its picture gives it. */
function useHeight(view: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = view.current;
    if (element === null) return undefined;
    const watch = new ResizeObserver(() => setHeight(element.offsetHeight));
    watch.observe(element);
    return () => watch.disconnect();
  }, [view]);
  return height;
}

function FloatingView({ application, onClose }: ViewProps) {
  const { t } = useTranslation();
  const { id, role } = application;
  const picture = usePicture(id);
  const view = useRef<HTMLElement>(null);
  const height = useHeight(view);
  const { room, place, step, drag } = useMoves(height);
  const { end, foot } = placeIn(place, room, height);
  const shape = picture === undefined ? "4 / 3" : `${picture.width} / ${picture.height}`;
  return (
    <section
      ref={view}
      data-part="floating-tab"
      aria-label={t("floating.label", { role })}
      className="fixed z-10 flex flex-col overflow-hidden rounded-card border border-line-strong bg-raised shadow-menu"
      style={{ width: widthIn(room), insetInlineEnd: end, bottom: foot }}
    >
      <Bar application={application} onClose={onClose} step={step} drag={drag} />
      <div
        className="relative max-h-80 min-h-0 overflow-hidden border-t border-line bg-sunken"
        style={{ aspectRatio: shape }}
      >
        {picture === undefined ? null : (
          <img
            src={picture.address}
            alt={t("floating.picture", { role })}
            draggable={false}
            className="absolute inset-0 size-full object-contain"
            onLoad={() => void window.applycalm.floatingSeen(picture.number)}
          />
        )}
      </div>
    </section>
  );
}

interface FloatingTabProps {
  /** The application open in the Workspace. */
  readonly open: string | undefined;
  /** Whether the page is one the view may lie over. */
  readonly shows: boolean;
}

/**
 * The view of the application whose agent works in the browser now, unless the person closed it.
 * It stays off the Workspace, whose cards and message box take the room it would lie on. Opening
 * that application lets a closed view come again.
 */
export function FloatingTab({ open, shows }: FloatingTabProps) {
  const { floatTab } = use(ChoicesContext);
  const { workingOn } = useFrameData();
  const [closed, setClosed] = useState<string>();
  const working = workingOn.find((one) => "agentDriving" in one && one.agentDriving === true);
  if (closed !== undefined && (working?.id !== closed || open === closed)) setClosed(undefined);
  if (!floatTab || !shows || working === undefined || working.id === closed) return null;
  return (
    <FloatingView key={working.id} application={working} onClose={() => setClosed(working.id)} />
  );
}
