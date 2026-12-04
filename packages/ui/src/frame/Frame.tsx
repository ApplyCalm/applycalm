import { PanelLeft } from "lucide-react";
import { createContext, type ReactNode, use, useEffect, useRef, useState } from "react";
import { IconButton } from "../Button.tsx";

interface FrameState {
  readonly shown: boolean;
  readonly toggle: () => void;
  readonly showSidebar: string;
}

const FrameContext = createContext<FrameState | undefined>(undefined);

/** The button at the start of the page header that shows the sidebar over the panes. */
export function SidebarButton() {
  const frame = use(FrameContext);
  if (frame === undefined) throw new Error("SidebarButton sits outside a Frame");
  return (
    <IconButton
      data-part="sidebar-button"
      icon={PanelLeft}
      pointing
      name={frame.showSidebar}
      aria-expanded={frame.shown}
      onClick={frame.toggle}
      className="-ms-2 wide:hidden"
    />
  );
}

interface FrameProps {
  /** The preview route, so a test can wait for the page it opened. */
  readonly screen: string;
  /** The sidebar. Shown over the panes, it is given the call that hides it again. */
  readonly sidebar: (onPick?: () => void) => ReactNode;
  /** The name of the button that shows the sidebar. */
  readonly showSidebar: string;
  /** What the whole app tells the person, above every pane. */
  readonly notice?: ReactNode;
  readonly children: ReactNode;
}

/**
 * The frame every page sits in (DESIGN.md, The frame). Under the wide breakpoint the sidebar
 * hides, and its button shows it over the agent pane, never over the browser's page.
 */
export function Frame({ screen, sidebar, showSidebar, notice, children }: FrameProps) {
  const [shown, setShown] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return undefined;
    // The sidebar comes before the page in reading order, so the focus moves into it.
    overlay.current?.querySelector("a")?.focus();
    const hide = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShown(false);
    };
    addEventListener("keydown", hide);
    return () => removeEventListener("keydown", hide);
  }, [shown]);
  const frame = { shown, toggle: () => setShown(!shown), showSidebar };
  return (
    <FrameContext value={frame}>
      <div data-screen={screen} className="flex h-screen overflow-hidden bg-surface text-ink">
        <div className="hidden shrink-0 wide:flex">{sidebar()}</div>
        {shown ? (
          <div
            data-overlay=""
            className="fixed inset-y-0 start-0 z-20 flex shadow-menu wide:hidden"
            ref={overlay}
          >
            {sidebar(() => setShown(false))}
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
