// Where the browser pane has its one Hand back: under the words of an empty or crashed page that name
// it, or in the toolbar (DESIGN.md, the browser pane).
import type { TabState } from "../../shared/browser.ts";
import type { Control } from "./browser-control.ts";
import { tabWithPage } from "./tab-with-page.ts";

/** Whether the tab on show is the agent's. */
export const isFirst = (tabs: TabState | undefined): boolean => (tabs?.shown ?? 0) === 0;

interface Pane {
  readonly tabs: TabState | undefined;
  readonly control: Control | undefined;
  /** Whether the bridge failed the pane, which then says that alone. */
  readonly trouble: boolean;
  /** Whether Hand back has the agent fill the form of `application` again. */
  readonly refills: boolean;
  readonly application: string | undefined;
}

/**
 * The application whose Hand back the page area offers, as the agent's tab has no page or a crashed
 * one. For none, the button is the toolbar's, as for a page that did not open, crashed before or not.
 */
export function refillsAt({ tabs, control, trouble, refills, application }: Pane) {
  const offered = refills && control !== undefined && "handBack" in control;
  if (!offered || trouble || !isFirst(tabs)) return undefined;
  const page = tabWithPage(tabs);
  const crashed = page?.crashed === true && page.failed === undefined;
  return page === undefined || crashed ? application : undefined;
}
