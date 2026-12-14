// The sidebar's two handles, from T3 Code's SidebarRail and SidebarRestoreHandle (ui/sidebar.tsx):
// the end edge drags the width and hides the sidebar when let go past its minimum, and the handle
// at the window's start edge brings it back on a click, or at the width a drag gives it.
import { useHideSidebar } from "@applycalm/ui";
import { type RefObject, use, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type PaneDrag, PaneDragContext } from "./pane-drag.ts";
import type { SidebarLayout } from "./pane-store.ts";
import { hidesOnRelease, restoresOnRelease, SIDEBAR } from "./pane-widths.ts";
import { type Bounds, type DragSession, useResizeDrag } from "./resize-drag.ts";

interface Parts {
  readonly dock: HTMLElement;
  readonly holder: HTMLElement;
}

/** The dock that shows the sidebar and the holder that keeps its width while the dock narrows. */
function partsOf(handle: HTMLElement): Parts | undefined {
  const frame = handle.ownerDocument.querySelector("[data-part=sidebar-frame]");
  const dock = frame?.querySelector<HTMLElement>("[data-part=sidebar-dock]");
  const holder = frame?.querySelector<HTMLElement>("[data-part=sidebar-holder]");
  return dock === undefined || dock === null || holder === undefined || holder === null
    ? undefined
    : { dock, holder };
}

/** Draws the sidebar `shown` wide, its content `width` wide, in the middle of a drag. */
function draw({ dock, holder }: Parts, shown: number, width: number): void {
  dock.style.setProperty("width", `${shown}px`);
  holder.style.setProperty("width", `${width}px`);
}

/** Whether a pane's edge is dragged, so the tab stands down under a picture of its page. */
function usePaneDrag(): PaneDrag {
  const paneDrag = use(PaneDragContext);
  if (paneDrag === undefined) throw new Error("The sidebar's handles sit outside the app's frame");
  return paneDrag;
}

/**
 * The layout as the last render left it. A drag outlives the render it began in, and a window
 * that narrows meanwhile lowers the width a drag that sizes nothing goes back to.
 */
function useLive(layout: SidebarLayout): RefObject<SidebarLayout> {
  const live = useRef(layout);
  useLayoutEffect(() => {
    live.current = layout;
  });
  return live;
}

/** Gives a drag under way the window's bounds whenever they change, as T3 Code's sidebar does. */
function useBounds(refresh: (bounds: Bounds) => void, min: number, max: number): void {
  useLayoutEffect(() => {
    refresh({ min, max });
  }, [refresh, min, max]);
}

interface EdgeSizing {
  readonly parts: Parts;
  readonly layout: RefObject<SidebarLayout>;
  /** Hides the sidebar as its button does, giving the focus it held to the button that shows it. */
  readonly hide: () => void;
  readonly setDragging: (dragging: boolean) => void;
}

/** The edge's drag: the width follows, and a width under a quarter of the minimum hides it. */
function edgeDrag({ parts, layout, hide, setDragging }: EdgeSizing): DragSession {
  const back = () => draw(parts, layout.current.width, layout.current.width);
  // A drag can cross the page, whose native view would keep the pointer, so the tab stands down.
  setDragging(true);
  return {
    width: layout.current.width,
    min: layout.current.min,
    max: layout.current.max,
    resize: (width, raw) => draw(parts, hidesOnRelease(raw) ? 0 : width, width),
    finish: (width, raw, moved) => {
      setDragging(false);
      if (!moved) back();
      else if (hidesOnRelease(raw)) {
        // It hides keeping the width it had, as the person left it before this drag.
        draw(parts, 0, layout.current.width);
        hide();
      } else {
        layout.current.keep(width);
      }
    },
    cancel: () => {
      setDragging(false);
      back();
    },
  };
}

const LINE =
  "after:absolute after:inset-y-0 after:start-1/2 after:w-0.5 hover:after:bg-line-strong active:after:bg-line-strong";

/** The handle on the open sidebar's end edge. A double-click sets the width back to 248. */
export function SidebarEdge({ layout }: { readonly layout: SidebarLayout }) {
  const { t } = useTranslation();
  const hide = useHideSidebar();
  const { setDragging } = usePaneDrag();
  const live = useLive(layout);
  const { refresh, ...drag } = useResizeDrag((event) => {
    const parts = partsOf(event.currentTarget);
    return parts === undefined ? undefined : edgeDrag({ parts, layout: live, hide, setDragging });
  });
  useBounds(refresh, layout.min, layout.max);
  return (
    <div
      data-part="sidebar-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label={t("frame.resizeSidebar")}
      aria-valuenow={layout.width}
      aria-valuemin={layout.min}
      aria-valuemax={layout.max}
      title={t("frame.resizeSidebar")}
      className={`absolute inset-y-0 -end-2 z-10 w-4 cursor-col-resize touch-none ${LINE}`}
      onDoubleClick={layout.reset}
      {...drag}
    />
  );
}

// A drag from the restore handle shows the sidebar no narrower than its minimum.
const shownAt = (width: number) => Math.max(SIDEBAR.min, width);

interface RestoreSizing {
  readonly parts: Parts;
  readonly layout: RefObject<SidebarLayout>;
  readonly dragged: { moved: boolean };
  readonly setDragging: (dragging: boolean) => void;
}

/** The restore handle's drag: from 48 out, the sidebar shows at the dragged width. */
function restoreDrag({ parts, layout, dragged, setDragging }: RestoreSizing): DragSession {
  setDragging(true);
  const back = () => {
    setDragging(false);
    draw(parts, 0, layout.current.width);
  };
  return {
    width: 0,
    min: 0,
    max: layout.current.max,
    resize: (width) => draw(parts, restoresOnRelease(width) ? shownAt(width) : 0, shownAt(width)),
    finish: (width, raw, moved) => {
      dragged.moved = moved;
      if (!moved || !restoresOnRelease(raw)) {
        back();
        return;
      }
      setDragging(false);
      draw(parts, shownAt(width), shownAt(width));
      layout.current.keep(shownAt(width));
      layout.current.setOpen(true);
    },
    cancel: back,
  };
}

/** The handle at the window's start edge, which fades in as the pointer comes near it. */
export function RestoreHandle({ layout }: { readonly layout: SidebarLayout }) {
  const { setDragging } = usePaneDrag();
  const [near, setNear] = useState(false);
  // A press that dragged is no click, so the click that ends it does not show the sidebar again.
  const dragged = useRef({ moved: false });
  const live = useLive(layout);
  const { refresh, ...drag } = useResizeDrag((event) => {
    // As T3 Code's: only a mouse drags it, as only a mouse brings it into sight.
    if (event.pointerType !== "mouse") return undefined;
    const parts = partsOf(event.currentTarget);
    if (parts === undefined) return undefined;
    return restoreDrag({ parts, layout: live, dragged: dragged.current, setDragging });
  });
  useBounds(refresh, 0, layout.max);
  // The header's button and mod+B name it to a screen reader, so this one is for the pointer.
  return (
    <div
      data-part="sidebar-restore"
      aria-hidden="true"
      className="fixed start-2 top-1/2 z-30 h-16 w-2 -translate-y-1/2"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setNear(true);
      }}
      onPointerLeave={() => setNear(false)}
    >
      <button
        type="button"
        tabIndex={-1}
        className={`absolute inset-0 cursor-col-resize touch-none before:absolute before:inset-y-0 before:start-0 before:w-1/2 before:rounded-chip before:bg-line-strong ${near ? "" : "opacity-0"}`}
        onClick={(event) => {
          if (dragged.current.moved) {
            dragged.current.moved = false;
            return;
          }
          // As T3 Code's: a click shows the sidebar when the pointer came near, or when a key made it.
          if (event.detail !== 0 && !near) return;
          layout.setOpen(true);
        }}
        {...drag}
      />
    </div>
  );
}
