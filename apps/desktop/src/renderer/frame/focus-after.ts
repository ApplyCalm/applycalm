// Where the keyboard goes once a notice is gone with the button that had it.
import type { JobFailure } from "./save-failure.ts";

/** Whether `place` can have the keyboard: a folded group keeps its links in the page. */
const takesFocus = (place: HTMLElement) =>
  place.checkVisibility({ visibilityProperty: true }) &&
  place.closest("[inert]") === null &&
  !place.matches(":disabled");

const all = (what: string) => [...document.querySelectorAll<HTMLElement>(what)];

/** What had the focus before, or else the application's own row, the open page's, or the sidebar's. */
function focusAfter({ about, from }: JobFailure): HTMLElement | undefined {
  // A narrow window has a second sidebar over the panes, and hides the first.
  const rows = (what: string) => all(`[data-part=sidebar] :is(${what})`);
  // A job search can have the application's number, and the page Workspace its address. Neither
  // names a role.
  const own = ["workspace", "applications"].map(
    (page) => `a[href="#${page}/${CSS.escape(about.id)}"]:has([data-role])`,
  );
  const places = [
    ...(from instanceof HTMLElement && from !== document.body ? [from] : []),
    ...rows(own.join()),
    ...rows('a[aria-current="page"]'),
    ...all("[data-part=sidebar-button]"),
  ];
  return places.find(takesFocus);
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
  let target: HTMLElement | undefined;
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
