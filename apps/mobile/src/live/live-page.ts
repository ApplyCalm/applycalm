// One application's page on the phone, as it is on the computer now: its newest picture, who holds
// the tab, and what became of what the person did. Nothing of it stays once it leaves the screen.
import type { Became, Picture } from "@applycalm/core/phone-link/live-tab";
import type { CallName, FromComputer } from "@applycalm/core/phone-link/messages";
import type { Clock } from "../link/clock.ts";
import type { PhoneLink } from "../link/phone-link.ts";
import { Fingers, type Shows } from "./fingers.ts";
import { Inputs } from "./inputs.ts";
import type { Point, Size } from "./lie.ts";
import type { LiveTab, LiveTabs, TabBar } from "./tabs.ts";

type Control = Extract<FromComputer, { readonly type: "control" }>;

/** What the person reads of what they did last. Without it, the picture alone shows it. */
export type Told =
  /** The first tap took the tab from the agent, and pressed nothing. */
  | "took"
  /** The page changed under the tap, so it did not go in. */
  | "missed"
  | "unheard"
  | "takeFirst"
  /** Someone else holds the tab now. */
  | "taken"
  /** The computer did not do what the button asks. */
  | "refused"
  | "unsure"
  /** The connection ended before the last tap had an answer. */
  | "lost"
  /** The page waits for typing, a choice or an answer, which this phone cannot give. */
  | "onComputer";

/** A picture on the phone, by a number no other one has since the app started. */
export interface Frame {
  readonly key: number;
  readonly picture: Picture;
}

type Asked = Extract<CallName, "takeControl" | "handBack" | "goBack" | "goForward" | "reload">;

export interface PageShown {
  /** Undefined until the computer named the tabs, on this connection or one before. */
  readonly tabs: readonly LiveTab[] | undefined;
  readonly tab: LiveTab | undefined;
  /** Whether the person had a page here, and none is left. A form that arrived ends it too. */
  readonly gone: boolean;
  /** Where the tab can go, while it is the one on show on the computer. */
  readonly bar: TabBar | undefined;
  /** The picture before the person, and the next one until the phone has drawn it. */
  readonly drawn: Frame | undefined;
  readonly coming: Frame | undefined;
  /** Whether the picture is from before the connection was lost, so it takes no tap. */
  readonly old: boolean;
  readonly yours: boolean;
  readonly locked: Control["locked"];
  readonly told: Told | undefined;
  readonly asking: Asked | undefined;
}

export interface PageTools {
  readonly link: PhoneLink;
  readonly tabs: LiveTabs;
  readonly clock: Clock;
  readonly now: () => number;
}

const NOTHING: PageShown = {
  tabs: undefined,
  tab: undefined,
  gone: false,
  bar: undefined,
  drawn: undefined,
  coming: undefined,
  old: false,
  yours: false,
  locked: null,
  told: undefined,
  asking: undefined,
};
/** What is known of one tab alone. */
const { drawn, coming, old, yours, locked, told, asking } = NOTHING;
const NEW_TAB = { drawn, coming, old, yours, locked, told, asking };

const TOLD: { readonly [became in Became]?: Told } = {
  took: "took",
  unheard: "unheard",
  noControl: "takeFirst",
  agentsTab: "takeFirst",
};

export class LivePage {
  static #frames = 0;
  readonly fingers: Fingers;
  readonly #application: string;
  readonly #tools: PageTools;
  readonly #inputs: Inputs;
  readonly #listeners = new Set<() => void>();
  #shown = NOTHING;
  #stop: (() => void) | undefined;
  #size: Size | undefined;
  /** The tab the computer sends pictures of, on this connection. */
  #watching: number | undefined;
  /** The application's tab that was on show on the computer last. */
  #onShow: number | undefined;
  /** Whether the line under the page says something newer than the person's last tap. */
  #newer = false;
  /** What a button asks for ends with this, as the tab or the connection does. */
  #round = 0;

  constructor(application: string, tools: PageTools) {
    this.#application = application;
    this.#tools = tools;
    this.#inputs = new Inputs({
      tell: tools.link.tell,
      tapped: (became) => this.#tapped(became),
      stopped: () => this.fingers.halt(),
    });
    this.fingers = new Fingers(tools, {
      tap: (picture, place) => this.#taps(picture, place),
      scroll: (picture, place, by) => this.#scrolls(picture, place, by),
    });
  }

  readonly shown = (): PageShown => this.#shown;

  readonly listen = (changed: () => void): (() => void) => {
    this.#listeners.add(changed);
    return () => this.#listeners.delete(changed);
  };

  /** Whether the person has the page before them. Once they do not, the phone gives up the tab and
   * forgets all it saw of it. */
  watched(now: boolean): void {
    if (now === (this.#stop !== undefined)) return;
    if (now) {
      const { link, tabs } = this.#tools;
      const stops = [
        link.listen(() => this.#connection()),
        link.onMessage((message) => this.#heard(message)),
        tabs.listen(() => this.#tabs()),
      ];
      this.#stop = () => {
        for (const stop of stops) stop();
      };
      this.#tabs();
      return;
    }
    this.#stop?.();
    this.#stop = undefined;
    this.#onShow = undefined;
    if (this.#watching !== undefined) this.#tools.link.tell({ type: "unwatch" });
    this.#ends();
    this.fingers.shows(undefined);
    this.#shows(NOTHING);
  }

  /** The room of the picture on the screen, in the page's own pixels. */
  sized(room: Size): void {
    const size = { width: Math.floor(room.width), height: Math.floor(room.height) };
    if (size.width < 1 || size.height < 1) return;
    if (size.width === this.#size?.width && size.height === this.#size.height) return;
    this.#size = size;
    this.fingers.sized(size);
    this.#watches(true);
  }

  /** The person picks another tab of the application. */
  choose(tab: number): void {
    const found = this.#shown.tabs?.find(({ id }) => id === tab);
    if (found !== undefined && tab !== this.#shown.tab?.id) this.#turnsTo(found);
  }

  /** The phone drew the picture `key`, or could not. The computer then sends the next one. */
  drew(key: number, broken = false): void {
    const { coming: next } = this.#shown;
    if (next?.key !== key) return;
    if (broken) this.#shows({ coming: undefined });
    else {
      this.fingers.shows(next.picture);
      this.#shows({ drawn: next, coming: undefined, old: false });
    }
    this.#tools.link.tell({ type: "seen", picture: next.picture.number });
  }

  readonly takeControl = () => this.#asks("takeControl");
  readonly handBack = () => this.#asks("handBack");
  readonly goBack = () => this.#asks("goBack");
  readonly goForward = () => this.#asks("goForward");
  readonly reload = () => this.#asks("reload");

  async #asks(name: Asked): Promise<void> {
    const { tab, asking: other } = this.#shown;
    if (tab === undefined || other !== undefined || this.#watching !== tab.id) return;
    this.fingers.halt();
    this.#shows({ asking: name, told: undefined });
    const round = this.#round;
    const input =
      name === "handBack" ? { tab: tab.id, application: tab.application } : { tab: tab.id };
    const { state } = await this.#tools.link.ask(name, input);
    if (round !== this.#round) return;
    const failed = state === "refused" ? "refused" : "unsure";
    this.#shows({ asking: undefined, ...(state === "done" ? {} : { told: failed }) });
  }

  #shows(change: Partial<PageShown>): void {
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }

  /** Nothing the person did on this tab or this connection gets an answer any more. */
  #ends(): boolean {
    this.#round += 1;
    this.#watching = undefined;
    this.fingers.cancel();
    return this.#inputs.forget();
  }

  #connection(): void {
    if (this.#tools.link.isOpen() || this.#watching === undefined) return;
    const tapped = this.#ends();
    this.#shows({
      ...NEW_TAB,
      drawn: this.#shown.drawn,
      old: this.#shown.drawn !== undefined,
      ...(tapped ? { told: "lost" } : {}),
    });
  }

  /** Follows the computer to the tab on show there, as when a page opened another. A person who
   * holds a tab stays on it, unless the one on show is new. */
  #tabs(): void {
    const now = this.#tools.tabs.of(this.#application);
    if (now === undefined) return;
    const { tab: before, tabs: known, yours: mine } = this.#shown;
    const onShow = now.onShow?.tab;
    const opened = known?.some(({ id }) => id === onShow) !== true;
    const turned = onShow !== this.#onShow && (opened || !mine);
    this.#onShow = onShow;
    const wanted = turned ? [onShow, before?.id] : [before?.id, onShow];
    const [tab = now.tabs[0]] = wanted.flatMap((id) => now.tabs.filter((one) => one.id === id));
    this.#shows({ tabs: now.tabs });
    if (tab?.id !== before?.id) this.#turnsTo(tab);
    else {
      this.#shows({ tab, bar: this.#barOf(tab) });
      this.#watches();
    }
  }

  #barOf(tab: LiveTab | undefined): TabBar | undefined {
    const onShow = this.#tools.tabs.of(this.#application)?.onShow;
    return onShow?.tab === tab?.id ? onShow : undefined;
  }

  #turnsTo(tab: LiveTab | undefined): void {
    if (tab === undefined && this.#watching !== undefined)
      this.#tools.link.tell({ type: "unwatch" });
    this.#ends();
    this.fingers.shows(undefined);
    this.#shows({ ...NEW_TAB, tab, gone: tab === undefined, bar: this.#barOf(tab) });
    this.#watches();
  }

  /** Asks for pictures of the tab, once for each connection and size of the screen. */
  #watches(resized = false): void {
    const { tab } = this.#shown;
    const known = this.#tools.tabs.of(this.#application) !== undefined;
    if (tab === undefined || this.#size === undefined || this.#stop === undefined || !known) return;
    if (this.#watching === tab.id && !resized) return;
    this.#watching = tab.id;
    this.#tools.link.tell({ type: "watch", tab: tab.id, ...this.#size });
  }

  #heard(message: FromComputer): void {
    if (message.type === "input") this.#inputs.answered(message);
    if (!("tab" in message) || message.tab !== this.#watching) return;
    if (message.type === "picture") {
      LivePage.#frames += 1;
      this.#shows({ coming: { key: LivePage.#frames, picture: message } });
    } else if (message.type === "control") this.#controls(message);
    else if (message.type === "unwatched") this.#unwatched();
    else this.#wants(message);
  }

  #controls({ yours: now, locked: lock }: Control): void {
    const { yours: before, told: line, asking: asked } = this.#shown;
    const taken = before && !now && lock === null && asked !== "handBack";
    if (!now) this.fingers.halt();
    this.#newer ||= taken;
    const gained = now && !before && line !== "took" ? undefined : line;
    this.#shows({ yours: now, locked: lock, told: taken ? "taken" : gained });
  }

  /** The tab closed or went to another page of the app. The next word of the tabs says which. */
  #unwatched(): void {
    this.#ends();
    this.#shows({ ...NEW_TAB, drawn: this.#shown.drawn, old: this.#shown.drawn !== undefined });
  }

  #wants(message: Extract<FromComputer, { readonly tab: number }>): void {
    const waits =
      (message.type === "field" && message.takesText) ||
      (message.type === "choices" && message.list !== null) ||
      (message.type === "box" && message.box !== null);
    if (!waits) return;
    this.#newer = true;
    this.#shows({ told: "onComputer" });
  }

  #taps(picture: Shows, place: Point): void {
    if (this.#shown.old || picture.tab !== this.#watching) return;
    this.#newer = false;
    this.#inputs.tap(picture, place);
  }

  /** The line stays until now, as its room is the page's too, and a tap needs the page as it was. */
  #tapped(became: Became): void {
    if (became !== "sent") this.#shows({ told: TOLD[became] ?? "missed" });
    else if (!this.#newer) this.#shows({ told: undefined });
  }

  #scrolls(on: Shows, place: Point, by: Point): void {
    const newest = this.#shown.drawn?.picture;
    if (newest === undefined || this.#shown.old || on.tab !== this.#watching) return;
    if (this.#shown.yours) {
      this.#inputs.scroll(newest, place, by);
      // The person went on, so no line asks them to tap again.
      if (this.#shown.told === "took") this.#shows({ told: undefined });
    } else {
      this.fingers.halt();
      if (this.#shown.told !== "takeFirst") this.#shows({ told: "takeFirst" });
    }
  }
}
