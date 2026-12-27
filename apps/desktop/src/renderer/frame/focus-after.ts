// Where the keyboard goes once a notice is gone with the button that had it.
import type { JobFailure } from "./save-failure.ts";

/** What had the focus before, or else the application's own row, the open page's, or the sidebar's. */
function focusAfter({ about, from }: JobFailure): HTMLElement | null {
  if (from instanceof HTMLElement && from !== document.body && from.isConnected) return from;
  const rows = document.querySelector("[data-part=sidebar]");
  return (
    rows?.querySelector<HTMLElement>(`a[href$="/${CSS.escape(about.id)}"]`) ??
    rows?.querySelector<HTMLElement>('a[aria-current="page"]') ??
    document.querySelector<HTMLElement>("[data-part=sidebar-button]")
  );
}

/**
 * Gives the focus back after `failed`. The change that was saved can take that place away too as the
 * lists are read again, as Snooze goes for Unsnooze and a row into its folder. The next one then gets
 * it, until the person takes the focus elsewhere.
 */
export function focusBack(failed: JobFailure): void {
  let target: HTMLElement | null = null;
  const give = () => {
    target = focusAfter(failed);
    target?.focus();
  };
  const watch = new MutationObserver(() => {
    if (target?.isConnected !== true && document.activeElement === document.body) give();
  });
  const elsewhere = (event: FocusEvent) => {
    if (event.target === target) return;
    watch.disconnect();
    document.removeEventListener("focusin", elsewhere);
  };
  document.addEventListener("focusin", elsewhere);
  give();
  watch.observe(document.body, { childList: true, subtree: true });
}
