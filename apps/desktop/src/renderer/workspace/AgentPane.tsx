// The agent pane, whose end edge drags its width as T3 Code's right panel's inner edge drags its
// own (RightPanelResizeHandle.tsx, usePreviewPanelInlineSize.ts). The handle lies wholly inside
// the pane, since the browser's page beside it is a native view that covers what the app draws.
import { type ReactNode, use, useCallback, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BesidePage } from "../find/SiteCard.tsx";
import { PaneDragContext } from "../frame/pane-drag.ts";
import { useAgentLayout } from "../frame/pane-store.ts";
import { AGENT, agentMax } from "../frame/pane-widths.ts";
import { type DragSession, useResizeDrag } from "../frame/resize-drag.ts";

const LINE =
  "after:absolute after:inset-y-0 after:end-0 after:w-px hover:after:bg-line-strong active:after:bg-line-strong";

/** Measures the row the pane shares with the browser, before the first paint and at each change. */
function useRow(): readonly [number, (pane: HTMLDivElement | null) => (() => void) | undefined] {
  const [row, setRow] = useState(Number.POSITIVE_INFINITY);
  const watch = useCallback((pane: HTMLDivElement | null) => {
    const parent = pane?.parentElement;
    if (parent === null || parent === undefined) return undefined;
    const measure = () => setRow(parent.clientWidth);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(parent);
    return () => watcher.disconnect();
  }, []);
  return [row, watch];
}

interface Sizing {
  readonly pane: HTMLElement;
  /** The widest the row leaves the pane as the drag starts. */
  readonly max: number;
  /** The width React drew last, which a drag that sized nothing goes back to. */
  readonly drawn: () => number;
  readonly keep: (width: number) => void;
  readonly setDragging: (dragging: boolean) => void;
}

function paneDrag({ pane, max, drawn, keep, setDragging }: Sizing): DragSession {
  const draw = (width: number) => pane.style.setProperty("width", `${width}px`);
  const back = () => {
    setDragging(false);
    draw(drawn());
  };
  setDragging(true);
  return {
    width: drawn(),
    min: AGENT.min,
    max,
    resize: draw,
    finish: (width, _raw, moved) => {
      if (!moved) {
        back();
        return;
      }
      setDragging(false);
      draw(width);
      keep(width);
    },
    cancel: back,
  };
}

interface AgentPaneProps {
  readonly children: ReactNode;
  /** No page stands beside it, so it takes the whole row and has no edge to drag. */
  readonly alone?: boolean;
}

/** The agent pane: what it holds, and the handle on its end edge. */
export function AgentPane({ children, alone = false }: AgentPaneProps) {
  const { t } = useTranslation();
  const layout = useAgentLayout();
  const paneDragging = use(PaneDragContext);
  if (paneDragging === undefined) throw new Error("The agent pane sits outside the app's frame");
  const [row, watchRow] = useRow();
  const width = layout.widthIn(row);
  const drawn = useRef(width);
  useLayoutEffect(() => {
    drawn.current = width;
  }, [width]);
  const max = agentMax(row);
  const { refresh, ...drag } = useResizeDrag((event) => {
    const pane = event.currentTarget.parentElement;
    if (pane === null) return undefined;
    const { setDragging } = paneDragging;
    return paneDrag({ pane, max, drawn: () => drawn.current, keep: layout.keep, setDragging });
  });
  // mod+B can show the sidebar in the middle of a drag, and the window can narrow, so the bound
  // follows the row the browser shares, as T3 Code's right panel follows its own.
  useLayoutEffect(() => {
    refresh({ min: AGENT.min, max });
  }, [refresh, max]);
  return (
    <div
      ref={watchRow}
      data-part={alone ? undefined : "agent"}
      className={
        alone
          ? "flex min-w-0 flex-1 flex-col"
          : "relative flex shrink-0 flex-col border-e border-line"
      }
      style={alone ? undefined : { width }}
    >
      <BesidePage>{children}</BesidePage>
      {alone ? null : (
        <div
          data-part="agent-edge"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("frame.resizeAgent")}
          aria-valuenow={width}
          aria-valuemin={AGENT.min}
          aria-valuemax={max}
          title={t("frame.resizeAgent")}
          className={`absolute inset-y-0 end-0 z-10 w-1 cursor-col-resize touch-none any-pointer-coarse:w-2 ${LINE}`}
          {...drag}
        />
      )}
    </div>
  );
}
