// F6 and Shift+F6 go from one part of the window to the next: the sidebar, the agent pane, the
// browser's bar and its page. Ported from T3 Code's workspaceFocus.ts, for these parts alone.
import { COMPOSER_FIELD } from "../workspace/composer-send.ts";

const APP = [
  "[data-part=sidebar-dock]",
  "[data-overlay]",
  "main:not(:has([data-part=agent], [data-part=browser]))",
  "[data-part=agent]",
  "[data-part=browser]",
];
// Settings stands over the app, so the keys stay among its own parts.
const SETTINGS = ["[data-page-window] nav", "[data-page-window] [data-section]"];

const FOCUSABLE =
  "a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]";

/** The browser's page, which the main process gives the keys. */
type Stop = HTMLElement | "page";

const shows = (element: Element): boolean =>
  element.getClientRects().length > 0 && element.closest("[inert]") === null;

function stopsNow(): Stop[] {
  const parts = document.querySelector("[data-page-window]") === null ? APP : SETTINGS;
  const found = parts.flatMap((part) => [...document.querySelectorAll<HTMLElement>(part)]);
  return found
    .filter(shows)
    .flatMap((part): Stop[] => (part.dataset["part"] === "browser" ? [part, "page"] : [part]));
}

/** Where the focus last was in each part, so a return to the part finds it there. */
const last = new WeakMap<Element, HTMLElement>();

export function rememberFocus(event: FocusEvent): void {
  const { target } = event;
  if (!(target instanceof HTMLElement)) return;
  const part = stopsNow().find((stop) => stop !== "page" && stop.contains(target));
  if (part !== undefined && part !== "page") last.set(part, target);
}

/** A control that went off, such as Reload while no page loads, cannot take the focus back. */
const holdsFocus = (element: Element): boolean =>
  shows(element) && element.matches(FOCUSABLE) && !element.matches(":disabled");

const follows = (element: Element, other: Element): boolean =>
  (other.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** The control that takes the focus: the last one or the next after it, or the part's own first. */
function entryOf(part: HTMLElement): HTMLElement | undefined {
  const before = last.get(part);
  const known = before !== undefined && part.contains(before) ? before : undefined;
  if (known !== undefined && holdsFocus(known)) return known;
  const usable = [...part.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.tabIndex >= 0 && holdsFocus(element),
  );
  return (
    (known && usable.find((element) => follows(element, known))) ??
    usable.find((element) => element.id === COMPOSER_FIELD) ??
    usable.find((element) => element.getAttribute("aria-current") === "page") ??
    usable[0]
  );
}

async function enter(stop: Stop): Promise<boolean> {
  if (stop === "page") return window.applycalm.focusPage();
  const entry = entryOf(stop);
  entry?.focus();
  return entry !== undefined && document.activeElement === entry;
}

/** Moves to the next part, or to the one before. `fromPage` says the browser's page had the keys. */
export async function movePart(step: 1 | -1, fromPage: boolean): Promise<void> {
  const stops = stopsNow();
  const at = stops.findIndex((stop) =>
    stop === "page" ? fromPage : !fromPage && stop.contains(document.activeElement),
  );
  // Outside every part, as on a page just opened, F6 starts at the first and Shift+F6 at the last.
  const start = at === -1 && step === -1 ? 0 : at;
  for (let tried = 1; tried <= stops.length; tried += 1) {
    const next = stops[(start + step * tried + stops.length * 2) % stops.length];
    // A page the browser does not show takes no keys, so the next part is asked.
    if (next !== undefined && (await enter(next))) return;
  }
}
