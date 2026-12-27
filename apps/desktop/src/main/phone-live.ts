// The live tab on the person's phones (ARCHITECTURE §8): which tabs a phone may watch, which one
// phone holds control of a tab, and every way that control ends. A press from a phone can send an
// application, so in doubt no phone holds the tab. A change here is the owner's to read line by
// line (AGENTS.md, rule 28).
import { personHandsBack, turnsOf } from "@applycalm/browser-engine/presses";
import type { TabState } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { BrowserState } from "@applycalm/core/phone-link/messages";
import type { WebContents } from "electron";
import type { BrowserActivity } from "../shared/job.ts";
import { PhoneSeat, type SeatOptions, type WatchTab } from "./phone-seat.ts";

/** The tabs beside each other of one application. */
export interface TabsOf {
  readonly application: number;
  readonly state: TabState;
}

type Move = "back" | "forward" | "reload";

/** What the live tab asks of the browser, the runs and the settings. */
export interface LiveApp {
  /** The tabs of each application, as the browser told of them last, whichever the pane shows. */
  readonly tabs: () => readonly TabsOf[];
  readonly pageOf: (tab: number) => WebContents | undefined;
  /** Shows the tab among those of its application. The pane stays with the one open there. */
  readonly show: (tab: number) => void;
  /** Moves the tab as the bar on the computer does. */
  readonly move: (tab: number, how: Move) => Promise<void>;
  /** Gives the tab the size of a phone, in the page's own pixels, or its own size back. */
  readonly sizeFor: (tab: number, phone: Size | undefined) => void;
  /** Whether the person points at a field on the computer. */
  readonly points: () => boolean;
  /** Who drives the tab. */
  readonly activity: (tab: number) => BrowserActivity;
  readonly takeControl: (fill: Exclude<BrowserActivity, string>) => Promise<void>;
  /** Whether agents run with the person's own tools, or one that started so is still at work. */
  readonly ownSetup: () => boolean;
  readonly watchTab: WatchTab;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/** A tab a phone watches, for the application it was open for as the watch began. */
export interface WatchedTab {
  readonly tab: number;
  readonly application: number;
  readonly page: WebContents;
}

interface Holder extends WatchedTab {
  readonly seat: PhoneSeat;
  /** How often the tab had changed hands, as each Hand back and each turn in it ends the control. */
  readonly turns: number;
}

/** Whether `tab` is `application`'s: the agent's, or a page that opened for the person to look at. */
const isOf = (tab: number, application: number) =>
  (tabOwners.ownerOf(tab) ?? tabOwners.sourceOf(tab)) === application;

export class PhoneLive {
  readonly #app: LiveApp;
  readonly #seats = new Set<PhoneSeat>();
  /** The one phone that may touch a tab now. */
  #holder: Holder | undefined;

  constructor(app: LiveApp) {
    this.#app = app;
  }

  /** The seat of one connection of an allowed phone. */
  sit(options: SeatOptions): PhoneSeat {
    const seat = new PhoneSeat(this, this.#app.watchTab, options);
    this.#seats.add(seat);
    return seat;
  }

  leaves(seat: PhoneSeat): void {
    this.#seats.delete(seat);
  }

  /** The open tab `tab` with its application, or nothing for a tab no phone may watch. */
  find(tab: number): WatchedTab | undefined {
    const application = this.#tabsWith(tab)?.application;
    if (application === undefined || !isOf(tab, application)) return undefined;
    const page = this.#app.pageOf(tab);
    return page && { tab, application, page };
  }

  /** Why no phone may touch any tab now. */
  locked(): "ownSetup" | "pointing" | null {
    // Such an agent has a shell, so it could let a phone of its own in and press Submit with it.
    if (this.#app.ownSetup()) return "ownSetup";
    return this.#app.points() ? "pointing" : null;
  }

  /** Whether `seat` may touch `watched` now, as no agent does and no other phone. */
  holds(seat: PhoneSeat, { tab, application, page }: WatchedTab): boolean {
    const holder = this.#holder;
    if (holder?.seat !== seat || holder.tab !== tab || holder.page !== page) return false;
    if (holder.application !== application || !this.#keeps(holder)) return false;
    return this.locked() === null;
  }

  /** Whether the agent fills `application`, so the first tap of a phone takes the tab from it. */
  agentFills({ tab, application }: WatchedTab): boolean {
    const now = this.#app.activity(tab);
    return typeof now === "object" && Number(now.application) === application;
  }

  /** Moves the tab `tab`, if it is the one on show of its application, as the computer's bar does. */
  async move(tab: number, how: Move): Promise<boolean> {
    const now = this.#tabsWith(tab)?.state;
    if (now?.tabs[now.shown]?.id !== tab) return false;
    await this.#app.move(tab, how);
    return true;
  }

  /**
   * Gives `seat` the tab it watches, from the agent, the computer or another phone, and says whether
   * it has it. The tab shows first of its application's, which Back, Forward and Reload move.
   */
  async take(seat: PhoneSeat, watched: WatchedTab): Promise<boolean> {
    // A phone that left meanwhile must not stop the agent, as nobody would have the tab then.
    if (!this.#mayTake(seat, watched)) return false;
    const fill = this.#app.activity(watched.tab);
    if (typeof fill === "object") {
      if (Number(fill.application) !== watched.application) return false;
      await this.#app.takeControl(fill);
    }
    if (!this.#mayTake(seat, watched) || !this.#free(watched.tab)) return false;
    const before = this.#holder?.seat;
    if (before !== undefined && before !== seat) this.release(before, "taken");
    this.#holder = { ...watched, seat, turns: turnsOf(watched.page) };
    this.#app.show(watched.tab);
    this.resize(seat);
    this.look();
    return true;
  }

  /** Gives the tab `seat` holds the size its phone has now. */
  resize(seat: PhoneSeat): void {
    if (this.#holder?.seat === seat && seat.size) this.#app.sizeFor(this.#holder.tab, seat.size);
  }

  /**
   * Ends the control `seat` has, if any, and gives the tab the computer's size back. Unless the phone
   * left by itself, what it did last lets no form leave, and what is on its way does nothing.
   */
  release(seat: PhoneSeat, why: "gone" | "taken"): void {
    const holder = this.#holder;
    if (holder?.seat !== seat) return;
    this.#holder = undefined;
    if (why === "taken" && !holder.page.isDestroyed()) personHandsBack(holder.page);
    seat.lost(holder.page);
    this.#app.sizeFor(holder.tab, undefined);
  }

  /** Something about the tabs, the turns or the settings changed. */
  look(): void {
    const holder = this.#holder;
    if (holder !== undefined && (!this.#keeps(holder) || this.#app.ownSetup()))
      this.release(holder.seat, "taken");
    for (const seat of this.#seats) seat.look();
  }

  /** The tabs of applications, as a phone hears of them. */
  browserState(): BrowserState {
    const sets = this.#app.tabs().map(({ application, state }) => {
      const tabs = state.tabs.filter(({ id }) => isOf(id, application));
      const shown = state.tabs[state.shown];
      return { application: String(application), state, tabs, shown };
    });
    return {
      type: "browserState",
      tabs: sets.flatMap(({ application, tabs }) =>
        tabs.map(({ id, title, address }) => ({ id, application, title, address })),
      ),
      shown: sets.flatMap(({ state, tabs, shown }) => {
        if (shown === undefined || !tabs.includes(shown)) return [];
        const { canGoBack, canGoForward, loading, failed, crashed } = state;
        const why = {
          ...(failed === undefined ? {} : { failed }),
          ...(crashed ? { crashed } : {}),
        };
        return [{ tab: shown.id, canGoBack, canGoForward, loading, ...why }];
      }),
    };
  }

  #tabsWith(tab: number): TabsOf | undefined {
    return this.#app.tabs().find(({ state }) => state.tabs.some(({ id }) => id === tab));
  }

  /** Whether `seat` still watches the open tab `watched`, which no lock keeps every phone off. */
  #mayTake(seat: PhoneSeat, watched: WatchedTab): boolean {
    return seat.isAt(watched) && this.#stands(watched) && this.locked() === null;
  }

  /** Whether no agent uses the tab, or the turn at work there gave it to the person. */
  #free(tab: number): boolean {
    const now = this.#app.activity(tab);
    return now === "person" || now === "idle";
  }

  /** Whether nothing ended the control of `holder` since it took the tab. */
  #keeps(holder: Holder): boolean {
    return this.#free(holder.tab) && this.#stands(holder) && turnsOf(holder.page) === holder.turns;
  }

  /** Whether the tab is still open, on the same page, for the same application. */
  #stands({ tab, application, page }: WatchedTab): boolean {
    const now = this.find(tab);
    return now?.application === application && now.page === page;
  }
}
