import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useInertBehind } from "./inert-behind.ts";

interface PageWindowProps {
  /** What a screen reader calls the window. */
  readonly label: string;
  /** The preview route, so a test can wait for the page it opened. */
  readonly screen: string;
  /** Escape, a press beside the window, or its own Close asks to close it. Its owner decides. */
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * A page drawn as a large window over the dimmed app, as T3 Code's Settings: at most 1280 by
 * 960 px, with the page that opened it behind. It sits under menus and dialogs, which open from
 * it. It is drawn in the app, so it never takes the focus from another app (AGENTS.md, rule 1).
 */
export function PageWindow({ label, screen, onClose, children }: PageWindowProps) {
  const { hold } = useInertBehind();
  const popup = useRef<HTMLDivElement | null>(null);
  // One callback for the window's life. A new one on each draw holds the page again, and makes
  // a list opened from the window inert with it.
  const shown = useCallback(
    (part: HTMLDivElement | null) => {
      popup.current = part;
      return hold(part);
    },
    [hold],
  );
  const backdrop = useRef<HTMLDivElement | null>(null);
  const byKeyboard = useRef(false);
  // The control that opened it, which takes the focus back after Escape, as in T3 Code.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  useEffect(
    () => () => {
      if (byKeyboard.current && opener?.isConnected && opener.closest("[inert]") === null)
        opener.focus();
    },
    [opener],
  );
  return (
    <BaseDialog.Root
      open
      onOpenChange={(next, details) => {
        if (next) return;
        // Base UI asks again on a held Escape once a menu in the window has closed.
        if (details.event instanceof KeyboardEvent && details.event.repeat) {
          details.cancel();
          return;
        }
        // Only a press on the backdrop is beside the window. A list in it closes as the press
        // starts, so the click that ends the press lands on the body, which is not.
        if (details.reason === "outside-press" && details.event.target !== backdrop.current) {
          details.cancel();
          return;
        }
        byKeyboard.current = details.reason === "escape-key";
        onClose();
      }}
    >
      <BaseDialog.Portal>
        {/* As T3 Code's: the app fades and blurs behind the window, so its cut edges read as backdrop. */}
        <BaseDialog.Backdrop
          ref={backdrop}
          className="fixed inset-0 z-25 bg-surface/60 backdrop-blur-xs"
        />
        <BaseDialog.Popup
          ref={shown}
          // The window itself takes the focus, so no control shows a ring until Tab.
          initialFocus={popup}
          aria-label={label}
          data-screen={screen}
          data-page-window=""
          className="fixed inset-6 z-25 m-auto flex max-h-240 max-w-7xl flex-col overflow-hidden rounded-sheet border border-line bg-surface text-ink shadow-sheet outline-none wide:inset-10"
        >
          {children}
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}
