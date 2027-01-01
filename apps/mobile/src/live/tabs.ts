// The tabs of the person's applications, as the computer last named them.
import type { BrowserState } from "@applycalm/core/phone-link/messages";
import type { Clock } from "@applycalm/core/phone-side/clock";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";

/** A computer without a tab says nothing of tabs, so after this long there are none. */
export const NO_TABS_MS = 2000;

export type LiveTab = BrowserState["tabs"][number];
/** Whether a tab can go back or forward, and what its page does now. */
export type TabBar = BrowserState["shown"][number];

export interface JobTabs {
  readonly tabs: readonly LiveTab[];
  /** The one of them that is on show on the computer. */
  readonly onShow: TabBar | undefined;
}

export class LiveTabs {
  readonly #link: PhoneLink;
  readonly #clock: Clock;
  readonly #listeners = new Set<() => void>();
  #open = false;
  #said: BrowserState | undefined;
  #fresh = false;
  #stopWaiting: () => void = () => undefined;

  constructor(link: PhoneLink, clock: Clock) {
    this.#link = link;
    this.#clock = clock;
    link.listen(() => this.#follow());
    link.onMessage((message) => {
      if (message.type === "browserState") this.#heard(message);
    });
    this.#follow();
  }

  /** What the computer said last, or undefined before its first word. */
  readonly said = (): BrowserState | undefined => this.#said;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** The tabs of `application`, or undefined until this connection named them. */
  of(application: string): JobTabs | undefined {
    if (!this.#fresh || this.#said === undefined) return undefined;
    const tabs = this.#said.tabs.filter((tab) => tab.application === application);
    const onShow = this.#said.shown.find(({ tab }) => tabs.some(({ id }) => id === tab));
    return { tabs, onShow };
  }

  #heard(said: BrowserState | undefined): void {
    this.#stopWaiting();
    this.#fresh = said !== undefined;
    this.#said = said;
    for (const changed of this.#listeners) changed();
  }

  #follow(): void {
    const before = this.#open;
    this.#open = this.#link.isOpen();
    if (this.#link.view().state !== "paired" && this.#said !== undefined) this.#heard(undefined);
    if (this.#open === before) return;
    this.#stopWaiting();
    this.#fresh = false;
    if (!this.#open) return;
    this.#stopWaiting = this.#clock.after(NO_TABS_MS, () =>
      this.#heard({ type: "browserState", tabs: [], shown: [] }),
    );
  }
}
