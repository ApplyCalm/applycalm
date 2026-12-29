// Where the keyboard goes once a notice is gone with the button that had it.
import type { JobFailure } from "./save-failure.ts";

/** What had the focus before, or else the application's own row, the open page's, or the sidebar's. */
function focusAfter({ about, from }: JobFailure): HTMLElement | null {
  if (from instanceof HTMLElement && from !== document.body && from.isConnected) return from;
  const rows = document.querySelector("[data-part=sidebar]");
  // A job search can have the application's number, and the page Workspace its address. Neither
  // names a role.
  const own = ["workspace", "applications"].map(
    (page) => `a[href="#${page}/${CSS.escape(about.id)}"]:has([data-role])`,
  );
  return (
    rows?.querySelector<HTMLElement>(own.join()) ??
    rows?.querySelector<HTMLElement>('a[aria-current="page"]') ??
    document.querySelector<HTMLElement>("[data-part=sidebar-button]")
  );
}

// The lists are read again in a moment, and what goes later is another change's.
const WATCHED_MS = 2000;
let ends = () => {};

/**
 * Gives the focus back after `failed`. The change that was saved can take that place away too as the
 * lists are read again, as Snooze goes for Unsnooze and a row into its folder. The next one then gets
 * it, for a moment, unless the person pressed something or the focus went elsewhere.
 */
export function focusBack(failed: JobFailure): void {
  ends();
  let target: HTMLElement | null = null;
  const give = () => {
    target = focusAfter(failed);
    target?.focus();
  };
  const watch = new MutationObserver(() => {
    if (target?.isConnected !== true && document.activeElement === document.body) give();
  });
  const over = new AbortController();
  const timer = setTimeout(() => ends(), WATCHED_MS);
  ends = () => {
    clearTimeout(timer);
    watch.disconnect();
    over.abort();
  };
  const how = { signal: over.signal, capture: true };
  document.addEventListener("pointerdown", () => ends(), how);
  document.addEventListener("keydown", () => ends(), how);
  document.addEventListener("focusin", ({ target: to }) => to === target || ends(), how);
  give();
  watch.observe(document.body, { childList: true, subtree: true });
}
