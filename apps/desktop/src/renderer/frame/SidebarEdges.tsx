// The sidebar's two handles, from T3 Code's SidebarRail and SidebarRestoreHandle (ui/sidebar.tsx):
// the end edge drags the width and hides the sidebar when let go past its minimum, and the handle
// at the window's start edge brings it back on a click, or at the width a drag gives it.
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SidebarLayout } from "./pane-store.ts";
import { hidesOnRelease, restoresOnRelease, SIDEBAR } from "./pane-widths.ts";
import { type DragSession, useResizeDrag } from "./resize-drag.ts";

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

/** The edge's drag: the width follows, and a width under a quarter of the minimum hides it. */
function edgeDrag(parts: Parts, layout: SidebarLayout): DragSession {
  const from = layout.width;
  return {
    width: from,
    min: layout.min,
    max: layout.max,
    resize: (width, raw) => draw(parts, hidesOnRelease(raw) ? 0 : width, width),
    finish: (width, raw, moved) => {
      if (!moved) draw(parts, from, from);
      else if (hidesOnRelease(raw)) {
        // It hides keeping the width it had, as the person left it before this drag.
        draw(parts, 0, from);
        layout.setOpen(false);
      } else {
        layout.keep(width);
      }
    },
    cancel: () => draw(parts, from, from),
  };
}

const LINE =
  "after:absolute after:inset-y-0 after:start-1/2 after:w-0.5 hover:after:bg-line-strong active:after:bg-line-strong";

/** The handle on the open sidebar's end edge. A double-click sets the width back to 248. */
export function SidebarEdge({ layout }: { readonly layout: SidebarLayout }) {
  const { t } = useTranslation();
  const drag = useResizeDrag((handle) => {
    const parts = partsOf(handle);
    return parts === undefined ? undefined : edgeDrag(parts, layout);
  });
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

/** The restore handle's drag: from 48 out, the sidebar shows at the dragged width. */
function restoreDrag(
  parts: Parts,
  layout: SidebarLayout,
  dragged: { moved: boolean },
): DragSession {
  const back = () => draw(parts, 0, layout.width);
  return {
    width: 0,
    min: 0,
    max: layout.max,
    resize: (width) => draw(parts, restoresOnRelease(width) ? shownAt(width) : 0, shownAt(width)),
    finish: (width, raw, moved) => {
      dragged.moved = moved;
      if (moved && restoresOnRelease(raw)) {
        draw(parts, shownAt(width), shownAt(width));
        layout.keep(shownAt(width));
        layout.setOpen(true);
      } else back();
    },
    cancel: back,
  };
}

/** The handle at the window's start edge, which fades in as the pointer comes near it. */
export function RestoreHandle({ layout }: { readonly layout: SidebarLayout }) {
  const [near, setNear] = useState(false);
  // A press that dragged is no click, so the click that ends it does not show the sidebar again.
  const dragged = useRef({ moved: false });
  const drag = useResizeDrag((handle) => {
    const parts = partsOf(handle);
    return parts === undefined ? undefined : restoreDrag(parts, layout, dragged.current);
  });
  // The header's button and mod+B name it to a screen reader, so this one is for the pointer.
  return (
    <div
      data-part="sidebar-restore"
      aria-hidden="true"
      className="fixed start-2 top-1/2 z-30 h-16 w-4 -translate-y-1/2"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setNear(true);
      }}
      onPointerLeave={() => setNear(false)}
    >
      <button
        type="button"
        tabIndex={-1}
        className={`absolute inset-0 cursor-col-resize touch-none before:absolute before:inset-y-0 before:start-0 before:w-1/2 before:rounded-chip before:bg-line-strong ${near ? "" : "opacity-0"}`}
        onClick={() => {
          if (dragged.current.moved) dragged.current.moved = false;
          else layout.setOpen(true);
        }}
        {...drag}
      />
    </div>
  );
}
