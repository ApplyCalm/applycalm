import { PanelLeft, PanelLeftClose } from "lucide-react";
import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { IconButton } from "../Button.tsx";
import { focusShowButton, useKeptFocus } from "./kept-focus.ts";

interface FrameState {
  readonly hideOverlay: () => void;
  /** The sidebar shows: beside the panes in a wide window, over them in a narrow one. */
  readonly shown: boolean;
  /** Shows the sidebar, or hides it, as T3 Code's toggle does. */
  readonly toggle: () => void;
  /** Hides the sidebar beside the panes, and gives the focus it held to the button that shows it. */
  readonly hide: () => void;
  readonly names: SidebarNames;
}

const FrameContext = createContext<FrameState | undefined>(undefined);

export function useFrame(): FrameState {
  const frame = use(FrameContext);
  if (frame === undefined) throw new Error("A sidebar button sits outside a Frame");
  return frame;
}

/** The call that hides the sidebar beside the panes as its button does, for a drag that hides it. */
export function useHideSidebar(): () => void {
  return useFrame().hide;
}

/** The button at the start of the page header that shows the sidebar while it is hidden. */
export function SidebarButton() {
  const frame = useFrame();
  // As tall as a title's line, with the button centred over it, so a header keeps its height
  // whether the button shows or not.
  return (
    <span
      className={`relative -ms-2 flex h-[1lh] shrink-0 items-center text-title leading-snug ${frame.shown ? "wide:hidden" : ""}`}
    >
      <IconButton
        data-part="sidebar-button"
        icon={PanelLeft}
        pointing
        name={frame.names.show}
        title={frame.names.showHint}
        aria-expanded={frame.shown}
        onClick={frame.toggle}
      />
      {frame.names.waits === undefined ? null : (
        <span
          data-part="sidebar-waits"
          className="pointer-events-none absolute end-1 top-1/2 size-1.5 -translate-y-3 rounded-full bg-link"
        />
      )}
      <span role="status" className="sr-only">
        {frame.names.waits}
      </span>
    </span>
  );
}

/** The button at the end of the sidebar's first row that hides it, as T3 Code's toggle does. */
export function HideSidebarButton() {
  const frame = useFrame();
  return (
    <IconButton
      icon={PanelLeftClose}
      pointing
      name={frame.names.hide}
      title={frame.names.hideHint}
      onClick={frame.toggle}
      className="-me-2"
    />
  );
}

/** The words of the sidebar's buttons, each with its shortcut for the hover. */
export interface SidebarNames {
  readonly show: string;
  readonly showHint: string;
  readonly hide: string;
  readonly hideHint: string;
  /** What waits for the person in the sidebar, which its button marks and says while it is hidden. */
  readonly waits?: string | undefined;
}

/** The sidebar beside the panes in a wide window, which the person sizes and hides. */
export interface Dock {
  readonly width: number;
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
  /** The handle on the sidebar's end edge, shown while it is open. */
  readonly edge: ReactNode;
  /** The handle at the window's start edge, shown while it is hidden. */
  readonly restore: ReactNode;
}

interface FrameProps {
  /** The preview route, so a test can wait for the page it opened. */
  readonly screen: string;
  /** The sidebar. Shown over the panes, it is given the call that hides it again. */
  readonly sidebar: (onPick?: () => void) => ReactNode;
  readonly names: SidebarNames;
  readonly dock: Dock;
  /** Whether a key press is the shortcut that shows or hides the sidebar. */
  readonly isToggle: (event: KeyboardEvent) => boolean;
  /** What the whole app tells the person, above every pane. */
  readonly notice?: ReactNode;
  readonly children: ReactNode;
}

/** Shows the sidebar over the panes, and hides it on Escape, with the focus moved into it. */
function useOverlay(shown: boolean, hide: () => void) {
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return undefined;
    // The sidebar comes before the page in reading order, so the focus moves into it.
    overlay.current?.querySelector("a")?.focus();
    const press = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !overlay.current?.closest("[inert]"))
        hide();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [shown, hide]);
  return overlay;
}

/**
 * Whether the window is wide, read from the docked sidebar's frame, which the `wide` breakpoint
 * shows. T3 Code's sidebar reads its mobile state from the window's width the same way.
 */
function useWide(docked: RefObject<HTMLDivElement | null>): boolean {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const frame = docked.current;
    if (frame === null) return undefined;
    const read = () => setWide(getComputedStyle(frame).display !== "none");
    read();
    // The frame's box goes to nothing and back as the breakpoint hides and shows it.
    const watcher = new ResizeObserver(read);
    watcher.observe(frame);
    return () => watcher.disconnect();
  }, [docked]);
  return wide;
}

/** Listens for the shortcut, as T3 Code's mod+B, until the frame leaves the page. */
function useToggleKey(isToggle: (event: KeyboardEvent) => boolean, toggle: () => void) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!isToggle(event)) return;
      event.preventDefault();
      toggle();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [isToggle, toggle]);
}

/**
 * The frame every page sits in (DESIGN.md, The frame). In a wide window the sidebar stands beside
 * the panes, sized by its edge and hidden by its button, as T3 Code's is. In a narrow one it hides,
 * and its button shows it over the agent pane, never over the browser's page.
 */
export function Frame({ screen, sidebar, names, dock, isToggle, notice, children }: FrameProps) {
  const [over, setOver] = useState(false);
  const docked = useRef<HTMLDivElement>(null);
  const wide = useWide(docked);
  // A wide window has no sidebar over the panes, so widening hides it, and narrowing again
  // leaves it hidden.
  if (wide && over) setOver(false);
  const hideOverlay = useStable(() => setOver(false));
  const overlay = useOverlay(over, hideOverlay);
  useKeptFocus({ docked, overlay }, wide, dock.open);
  // A hidden part takes no focus, so the focus moves to the button that brings it back.
  const hideDock = () => {
    const holding = docked.current?.contains(document.activeElement) === true;
    dock.onOpen(false);
    if (holding) requestAnimationFrame(() => focusShowButton());
  };
  const toggle = useStable(() => {
    if (wide) {
      if (dock.open) hideDock();
      else dock.onOpen(true);
    } else setOver((now) => !now);
  });
  useToggleKey(isToggle, toggle);
  // As T3 Code's sidebar state: the docked sidebar in a wide window, the one over the panes in a
  // narrow one.
  const frame = { shown: wide ? dock.open : over, toggle, hide: hideDock, hideOverlay, names };
  return (
    <FrameContext value={frame}>
      <div data-screen={screen} className="flex h-screen overflow-hidden bg-surface text-ink">
        <div ref={docked} data-part="sidebar-frame" className="relative hidden shrink-0 wide:flex">
          <div
            data-part="sidebar-dock"
            inert={!dock.open}
            className="flex overflow-hidden"
            style={{ width: dock.open ? dock.width : 0 }}
          >
            <div data-part="sidebar-holder" className="flex shrink-0" style={{ width: dock.width }}>
              {sidebar()}
            </div>
          </div>
          {dock.open ? dock.edge : null}
        </div>
        {dock.open ? null : <div className="hidden wide:contents">{dock.restore}</div>}
        {over ? (
          <div
            data-overlay=""
            className="fixed inset-y-0 start-0 z-20 flex w-sidebar shadow-menu wide:hidden"
            ref={overlay}
          >
            {sidebar(() => setOver(false))}
          </div>
        ) : null}
        <main className="flex min-w-0 flex-1 flex-col">
          {notice}
          <div className="flex min-h-0 flex-1">{children}</div>
        </main>
      </div>
    </FrameContext>
  );
}

/** A call that keeps its identity across renders and always runs the latest `run`. */
function useStable(run: () => void): () => void {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  const [stable] = useState(() => () => latest.current());
  return stable;
}
