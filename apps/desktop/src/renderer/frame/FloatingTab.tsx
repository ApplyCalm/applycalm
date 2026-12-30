// The small view of the agent's tab while the person is on another page of the app, as T3 Code's
// floating preview (ThreadPreviewMiniPlayer.tsx). It is a picture: a click on it reaches no page.
import { AppWindow, GripVertical, X } from "lucide-react";
import { type PointerEvent, type RefObject, use, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CutText, FOCUS, Icon, IconButton } from "@applycalm/ui";
import type { FloatingPicture } from "../../shared/floating-tab.ts";
import { ChoicesContext } from "../choices.ts";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import {
  type Floats,
  floats,
  keptPlace,
  movedBy,
  type Place,
  placeIn,
  type Room,
  roomUnder,
  type Size,
  sizeIn,
  stepOf,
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

/** The pictures of `application`'s tab, the last one until the next is there. None once it closed. */
function usePicture(application: string): FloatingPicture | null {
  const [picture, setPicture] = useState<FloatingPicture | null>(null);
  useEffect(() => {
    const stop = window.applycalm.onFloatingPicture((next) => {
      if (next === null || next.application === application) setPicture(next);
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
function useMoves(room: Room, size: Size) {
  const [place, setPlace] = useState<Place>(() => keptPlace(localStorage.getItem(PLACE)));
  const held = useRef<{ pointer: number; x: number; y: number; from: Place }>(undefined);
  const moveTo = (from: Place, right: number, down: number) => {
    const rtl = document.documentElement.dir === "rtl";
    const next = placeIn(movedBy(from, right, down, rtl), room, size);
    localStorage.setItem(PLACE, JSON.stringify(next));
    setPlace(next);
  };
  const now = () => placeIn(place, room, size);
  const letGo = (event: PointerEvent<HTMLElement>) => {
    if (held.current?.pointer === event.pointerId) held.current = undefined;
  };
  return {
    now,
    step: (key: string): boolean => {
      const step = stepOf(key);
      if (step !== undefined) moveTo(now(), ...step);
      return step !== undefined;
    },
    drag: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        // One pointer holds the view, so a second finger on the bar takes nothing over.
        if (event.button !== 0 || held.current !== undefined) return;
        const { pointerId: pointer, clientX: x, clientY: y } = event;
        event.currentTarget.setPointerCapture(pointer);
        held.current = { pointer, x, y, from: now() };
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const { current } = held;
        if (current?.pointer !== event.pointerId) return;
        moveTo(current.from, event.clientX - current.x, event.clientY - current.y);
      },
      onPointerUp: letGo,
      onLostPointerCapture: letGo,
    },
  };
}

interface ViewProps {
  readonly application: { readonly id: string; readonly role: string; readonly company: string };
  /** In how many applications the agent works in the browser now. */
  readonly atWork: number;
  readonly onClose: () => void;
}

/** A press on a button of the bar begins no drag. */
const ownPress = (event: PointerEvent) => event.stopPropagation();

type BarProps = ViewProps & Pick<ReturnType<typeof useMoves>, "step" | "drag">;

/** The view's bar: which application it is of, what moves it, Open and Close. */
function Bar({ application: { id, role, company }, atWork, onClose, step, drag }: BarProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const at = { company: isolated(company), total: count(atWork, locale) };
  const alone = company === "" ? t("floating.working") : t("floating.at", at);
  // The view shows one of them, so it says that others are at work too.
  const beside = company === "" ? t("floating.oneOf", at) : t("floating.oneOfAt", at);
  return (
    <div
      className="flex h-12 shrink-0 cursor-grab touch-none items-center gap-1 ps-3 pe-1 select-none active:cursor-grabbing"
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
      <p className="flex min-w-0 flex-1 flex-col text-small">
        <CutText text={role} className="font-medium" />
        <CutText text={atWork > 1 ? beside : alone} className="text-ink-muted" />
      </p>
      <IconButton
        icon={AppWindow}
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

/** Has the page under the view leave `room` at its foot (.page-scroll in styles.css). */
function useRoomUnder(room: number): void {
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("--floating-room", `${room}px`);
    return () => {
      style.removeProperty("--floating-room");
    };
  }, [room]);
}

/** The view comes with its first picture, so it never stands empty. */
function FloatingView(props: ViewProps) {
  const picture = usePicture(props.application.id);
  return picture === null ? null : <Panel {...props} picture={picture} />;
}

function Panel({
  application,
  atWork,
  onClose,
  picture,
}: ViewProps & { readonly picture: FloatingPicture }) {
  const { t } = useTranslation();
  const { role } = application;
  const view = useRef<HTMLElement>(null);
  const height = useHeight(view);
  const room = useRoom();
  const frame = sizeIn(room, picture);
  const { now, step, drag } = useMoves(room, { width: frame.width, height });
  const { end, foot } = now();
  useRoomUnder(roomUnder({ end, foot }, height));
  const closes = () => {
    // The keyboard goes on from the page's title, as the button it was on goes with the view.
    if (view.current?.contains(document.activeElement) === true)
      document.querySelector("h1")?.focus();
    onClose();
  };
  return (
    <section
      ref={view}
      data-part="floating-tab"
      aria-label={t("floating.label", { role })}
      className="fixed z-10 flex flex-col overflow-hidden rounded-card border border-line-strong bg-raised shadow-menu"
      style={{ width: frame.width, insetInlineEnd: end, bottom: foot }}
    >
      <Bar application={application} atWork={atWork} onClose={closes} step={step} drag={drag} />
      <div
        className="relative min-h-0 overflow-hidden border-t border-line bg-sunken"
        style={{ height: frame.height }}
      >
        {/* One of its own each, as two alike in a row would load once and end the pictures. */}
        <img
          key={picture.number}
          src={picture.address}
          alt={t("floating.picture", { role })}
          draggable={false}
          decoding="sync"
          className="absolute inset-0 size-full object-contain"
          onLoad={() => void window.applycalm.floatingSeen(picture.number)}
        />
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
 * The view of an application whose agent works in the browser now, unless the person closed it.
 * It stays off the Workspace, whose cards and message box take the room it would lie on. Opening
 * an application whose view was closed lets it come again.
 */
export function FloatingTab({ open, shows }: FloatingTabProps) {
  const { floatTab } = use(ChoicesContext);
  const { workingOn } = useFrameData();
  const [before, setBefore] = useState<Floats>({ shown: undefined, closed: [] });
  const working = workingOn.filter((one) => "agentDriving" in one && one.agentDriving === true);
  const driving = working.map(({ id }) => id);
  const now = floats(driving, before, open);
  if (now.shown !== before.shown || now.closed.length !== before.closed.length) setBefore(now);
  const application = working.find(({ id }) => id === now.shown);
  if (!floatTab || !shows || application === undefined) return null;
  // None of those at work now takes the place of the one the person closed.
  const closes = () => setBefore({ shown: undefined, closed: [...now.closed, ...driving] });
  return (
    <FloatingView
      key={application.id}
      application={application}
      atWork={working.length}
      onClose={closes}
    />
  );
}
