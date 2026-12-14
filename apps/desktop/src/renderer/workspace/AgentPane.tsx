// The agent pane, whose end edge drags its width as T3 Code's right panel's inner edge drags its
// own (RightPanelResizeHandle.tsx, usePreviewPanelInlineSize.ts). The handle lies wholly inside
// the pane, since the browser's page beside it is a native view that covers what the app draws.
import { type ReactNode, use, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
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
  readonly from: number;
  readonly max: number;
  readonly keep: (width: number) => void;
  readonly setDragging: (dragging: boolean) => void;
}

function paneDrag({ pane, from, max, keep, setDragging }: Sizing): DragSession {
  const draw = (width: number) => pane.style.setProperty("width", `${width}px`);
  setDragging(true);
  return {
    width: from,
    min: AGENT.min,
    max,
    resize: draw,
    finish: (width, _raw, moved) => {
      setDragging(false);
      draw(moved ? width : from);
      if (moved) keep(width);
    },
    cancel: () => {
      setDragging(false);
      draw(from);
    },
  };
}

/** The agent pane: what it holds, and the handle on its end edge. */
export function AgentPane({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const layout = useAgentLayout();
  const paneDragging = use(PaneDragContext);
  if (paneDragging === undefined) throw new Error("The agent pane sits outside the app's frame");
  const [row, watchRow] = useRow();
  const width = layout.widthIn(row);
  const drag = useResizeDrag((handle) => {
    const pane = handle.parentElement;
    if (pane === null) return undefined;
    const { setDragging } = paneDragging;
    return paneDrag({ pane, from: width, max: agentMax(row), keep: layout.keep, setDragging });
  });
  return (
    <div
      ref={watchRow}
      data-part="agent"
      className="relative flex shrink-0 flex-col border-e border-line"
      style={{ width }}
    >
      {children}
      <div
        data-part="agent-edge"
        role="separator"
        aria-orientation="vertical"
        aria-label={t("frame.resizeAgent")}
        aria-valuenow={width}
        aria-valuemin={AGENT.min}
        aria-valuemax={agentMax(row)}
        title={t("frame.resizeAgent")}
        className={`absolute inset-y-0 end-0 z-10 w-1 cursor-col-resize touch-none any-pointer-coarse:w-2 ${LINE}`}
        {...drag}
      />
    </div>
  );
}
