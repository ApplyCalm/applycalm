// One application's page on the phone, as it is on the computer now: its newest picture, who holds
// the tab, and what became of what the person did. Nothing of it stays once it leaves the screen.
import {
  type Became,
  type HandBackChoice,
  HandBackResult,
  type Picture,
} from "../../phone-link/live-tab.ts";
import { Schema } from "effect";
import type { FromComputer } from "../../phone-link/messages.ts";
import type { Clock } from "../clock.ts";
import { Fingers, type Shows } from "./fingers.ts";
import { type Answered, Inputs } from "./inputs.ts";
import type { Point, Size } from "./lie.ts";
import type { Line } from "./line.ts";
import { type Asked, NEW_TAB, NOTHING, type PageShown, type Told } from "./page-shown.ts";
import { Sends } from "./sends.ts";
import type { LiveLink, LiveTab, LiveTabs, TabBar } from "./tabs.ts";
import type { Emptied, RemoteKey, Strike } from "./typed.ts";
import { Typing } from "./typing.ts";

type Control = Extract<FromComputer, { readonly type: "control" }>;

export interface PageTools {
  readonly link: LiveLink;
  readonly tabs: LiveTabs;
  readonly clock: Clock;
  readonly now: () => number;
  /** The tabs that may miss some of what the person typed, until they typed on or read so there,
   * with the page itself before them. */
  readonly cut: Set<number>;
  /** Whether the person is at a computer, whose keyboard waits for no field to open it, and whose
   * line over the page has a room of its own. */
  readonly atComputer?: boolean;
}

/** How long a button waits for what the person typed before it. */
export const SETTLES_MS = 4000;

const TOLD: { readonly [became in Became]?: Told } = {
  took: "took",
  unheard: "unheard",
  noControl: "takeFirst",
  agentsTab: "takeFirst",
  tapFirst: "tapFirst",
};

/** What a button does to the page before the person, and to no other. */
const ON_PAGE: ReadonlySet<Asked> = new Set(["reload", "goBack", "goForward"]);
const isHandBack = Schema.is(HandBackResult);

export class LivePage {
  static #frames = 0;
  readonly fingers: Fingers;
  readonly #application: string;
  readonly #tools: PageTools;
  readonly #inputs: Inputs;
  readonly #typing: Typing;
  readonly #listeners = new Set<() => void>();
  #shown = NOTHING;
  #stop: (() => void) | undefined;
  #size: Size | undefined;
  /** Where the person tapped last, which the keyboard must not cover. */
  #at: Point | undefined;
  /** The tab the computer sends pictures of, on this connection. */
  #watching: number | undefined;
  /** The application's tab that was on show on the computer last. */
  #onShow: number | undefined;
  /** Whether the line under the page says something newer than the person's last tap. */
  #newer = false;
  /** Whether the person read, with this page before them, that letters are missing. */
  #read = false;
  /** What a button asks for ends with this, as the tab or the connection does. */
  #round = 0;
  readonly #sends = new Sends();

  constructor(application: string, tools: PageTools) {
    this.#application = application;
    this.#tools = tools;
    this.#inputs = new Inputs({
      tell: tools.link.tell,
      tapped: (became) => {
        this.#typing.tapped(became === "sent");
        this.#became(became);
      },
      stopped: () => this.fingers.halt(),
    });
    this.#typing = new Typing({
      strikes: (strike, answered) => this.#strikes(strike, answered),
      changed: () => {
        const typing = this.#typing.value;
        if (typing === undefined) this.fingers.keeps(undefined);
        this.#shows(typing === undefined ? { typing, secret: false } : { typing });
      },
      failed: (became) =>
        this.#shows({ told: became === "unheard" ? "cut" : (TOLD[became] ?? "cut") }),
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
    this.#leaves();
    this.fingers.shows(undefined);
    this.#shows(NOTHING);
  }

  /** The room of the picture on the screen, in the page's own pixels. The keyboard takes part of it
   * and the page keeps its size, as one that changed would move under the person's finger. */
  sized(room: Size, typing = false): void {
    const size = { width: Math.floor(room.width), height: Math.floor(room.height) };
    if (size.width < 1 || size.height < 1) return;
    this.fingers.sized(size);
    if (typing) return;
    if (size.width === this.#size?.width && size.height === this.#size.height) return;
    this.#size = size;
    this.#watches(true);
  }

  /** The screen drew `line` under the page. Another line can stand in the place of what was told. */
  readonly drewLine = (line: Line | undefined): void => {
    if (line === "cut" && this.#watching !== undefined) this.#read = true;
  };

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
      // The person tapped a field of the page before, and this one may be another site's.
      const before = this.#shown.drawn?.picture;
      if (before?.document !== next.picture.document) {
        this.#stops(this.#typing.ends());
        if (this.#shown.question)
          this.#shows({ question: undefined, told: this.#sends.leftOf(before) });
      }
      this.#shows({ drawn: next, coming: undefined, old: false });
    }
    this.#tools.link.tell({ type: "seen", picture: next.picture.number });
  }

  /** The phone's own field holds `value` now. `emptied` comes while an iPhone may have emptied it. */
  readonly types = (value: string, emptied?: Emptied) => this.#typing.types(value, emptied);
  readonly presses = (key: RemoteKey) => this.#typing.strikes(key);
  /** A key of a computer's own keyboard, as `Typing.keys` takes it. */
  readonly keys = (key: RemoteKey): void => {
    if (!this.#shown.yours) this.#shows({ told: "takeFirst" });
    else if (!this.#typing.keys(key)) this.#shows({ told: this.#shown.told ?? "missed" });
  };
  readonly stopsTyping = () => this.#typing.closes();

  /** The person chooses the option at `option` of the list, or closes it with none. */
  picks(option: number | undefined): void {
    const { list, tab } = this.#shown;
    if (list === undefined || tab === undefined) return;
    this.#shows({ list: undefined });
    if (option === undefined) return;
    this.#newer = false;
    this.#typing.chose();
    this.#inputs.asks({ type: "choose", tab: tab.id, list: list.id, option }, (became) =>
      this.#became(became === "gone" ? "listGone" : became),
    );
  }

  /** The person's answer to the page's message. */
  answers(ok: boolean): void {
    const { box, tab, answering } = this.#shown;
    if (box === undefined || tab === undefined || answering) return;
    this.#shows({ answering: true });
    this.#inputs.asks({ type: "answerBox", tab: tab.id, box: box.id, ok }, (became) => {
      this.#shows({ answering: false });
      // One that is gone was answered at the computer, or left with its page.
      if (became !== "gone") this.#became(became);
    });
  }

  readonly takeControl = () => this.#asks("takeControl");
  readonly handBack = () => this.#asks("handBack");
  readonly answerHandBack = async (
    answer: HandBackChoice["answer"],
    question = this.#shown.question,
  ) => {
    if (question === undefined || this.#shown.question !== question || !this.#shown.yours) return;
    await this.#asks("handBack", "", { answer, question });
  };
  readonly goBack = () => this.#asks("goBack");
  readonly goForward = () => this.#asks("goForward");
  readonly reload = () => this.#asks("reload");
  /** The person's Send it, for the form the computer holds as `form`. */
  readonly sendsForm = (form: string) => this.#asks("sendHeldForm", form);

  async #asks(name: Asked, form = "", choice?: HandBackChoice): Promise<void> {
    const { tab, asking: other } = this.#shown;
    if (tab === undefined || other !== undefined || this.#watching !== tab.id) return;
    this.fingers.halt();
    this.#typing.closes();
    // A form that may be out is for the person to check on the page they take.
    const stays = name === "takeControl" && this.#shown.told === "maybeSent";
    this.#shows({ asking: name, told: stays ? "maybeSent" : undefined, question: undefined });
    const round = this.#round;
    const on = this.#shown.drawn?.picture;
    const moved = () => on?.document !== this.#shown.drawn?.picture.document;
    await this.#settles();
    if (round !== this.#round) return;
    if (ON_PAGE.has(name) && moved()) return this.#shows({ asking: undefined });
    if (choice && (!this.#shown.yours || moved()))
      return this.#shows({ asking: undefined, told: "formChanged" });
    const { id, application } = tab;
    const own =
      name === "handBack" ? { tab: id, application, ...(choice && { choice }) } : { tab: id };
    if (name === "sendHeldForm") {
      const became = await this.#sends.asks(this.#tools.link, { application, form }, on);
      return round === this.#round ? this.#shows({ asking: undefined, ...became }) : undefined;
    }
    const reply = await this.#tools.link.ask(name, own);
    if (round !== this.#round) return;
    const { state } = reply;
    if (name === "handBack" && state === "done" && reply.value !== undefined) {
      if (!isHandBack(reply.value)) return this.#shows({ asking: undefined, told: "unsure" });
      if (reply.value === "changed" || moved())
        return this.#shows({ asking: undefined, told: this.#sends.leftOf(on) });
      const question = this.#shown.yours ? reply.value.question : undefined;
      return this.#shows({ asking: undefined, question });
    }
    const failed = state === "refused" ? "refused" : "unsure";
    this.#shows({ asking: undefined, ...(state === "done" ? {} : { told: failed }) });
  }

  /** The person goes to another screen, once the page has what they typed. */
  readonly settles = (): Promise<void> => {
    this.#typing.closes();
    return this.#settles();
  };

  /** Waits until the page has all the person typed, or for a while. */
  #settles(): Promise<void> {
    return new Promise((done) => {
      const stop = this.#tools.clock.after(SETTLES_MS, () => this.#stops(this.#typing.ends()));
      this.#typing.whenAtRest(() => {
        stop();
        done();
      });
    });
  }

  #shows(change: Partial<PageShown>): void {
    if (change.told === "cut" && this.#shown.told !== "cut") this.#read = false;
    this.#shown = { ...this.#shown, ...change };
    for (const changed of this.#listeners) changed();
  }

  /** The person or the page went elsewhere, which waits for nothing that is on its way. */
  #leaves(): void {
    const { tab, told } = this.#shown;
    if (tab !== undefined) {
      const unread = told === "cut" && !this.#read;
      if (this.#typing.ends() || unread) this.#tools.cut.add(tab.id);
      else if (this.#read) this.#tools.cut.delete(tab.id);
    }
    this.#ends();
  }

  #cutIn(tab: LiveTab | undefined): "cut" | undefined {
    return tab !== undefined && this.#tools.cut.has(tab.id) ? "cut" : undefined;
  }

  /** Nothing the person did on this tab or this connection gets an answer any more. */
  #ends(): boolean {
    this.#round += 1;
    this.#watching = undefined;
    this.#at = undefined;
    this.#read = false;
    this.fingers.cancel();
    this.#typing.ends();
    return this.#inputs.forget();
  }

  #connection(): void {
    if (this.#tools.link.isOpen() || this.#watching === undefined) return;
    const { tab, told, asking } = this.#shown;
    if ((this.#typing.ends() || told === "cut") && tab !== undefined) this.#tools.cut.add(tab.id);
    const lost = this.#ends() ? "lost" : undefined;
    const pressed = asking === "sendHeldForm" || told === "maybeSent" ? "maybeSent" : lost;
    this.#shows({
      ...NEW_TAB,
      drawn: this.#shown.drawn,
      old: this.#shown.drawn !== undefined,
      // Letters on their way count as pressed too, and the person has to look at what they typed.
      told: pressed === "maybeSent" ? pressed : (this.#cutIn(tab) ?? pressed),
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
    this.#leaves();
    this.fingers.shows(undefined);
    const now = { tab, bar: this.#barOf(tab), told: this.#cutIn(tab) };
    this.#shows({ ...NEW_TAB, ...now, gone: tab === undefined });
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
      const address = this.#addressOf(message);
      this.#shows({ coming: { key: LivePage.#frames, address, picture: message } });
    } else if (message.type === "control") this.#controls(message);
    else if (message.type === "unwatched") this.#unwatched();
    else this.#wants(message);
  }

  /** Where the page of `picture` was. The computer names the tab's address apart from its pictures,
   * so one more of the document before can come once the tab has the next address. */
  #addressOf({ tab, document }: Picture): string {
    const { coming, drawn, tab: now } = this.#shown;
    const before = coming ?? drawn;
    const same = before?.picture.tab === tab && before.picture.document === document;
    return same ? before.address : (now?.address ?? "");
  }

  #controls({ yours: now, locked: lock }: Control): void {
    const { yours: before, told: line, asking: asked } = this.#shown;
    const taken = before && !now && lock === null && asked !== "handBack";
    const lost = !now && this.#typing.ends();
    if (!now) {
      this.fingers.halt();
      this.#shows({ list: undefined, question: undefined });
    }
    this.#newer ||= taken || lost;
    const stays = line === "took" || line === "cut" || line === "maybeSent";
    const gained = now && !before && !stays ? undefined : line;
    const holder = taken ? "taken" : gained;
    // Take control shows that they lost the page, and nothing else that letters are missing.
    this.#shows({ yours: now, locked: lock, told: lost ? "cut" : holder });
  }

  /** The tab closed or went to another page of the app. The next word of the tabs says which. */
  #unwatched(): void {
    this.#ends();
    this.#shows({ ...NEW_TAB, drawn: this.#shown.drawn, old: this.#shown.drawn !== undefined });
  }

  #wants(message: Extract<FromComputer, { readonly tab: number }>): void {
    if (message.type === "choices") this.#shows({ list: message.list ?? undefined });
    if (message.type === "box") this.#shows({ box: message.box ?? undefined, answering: false });
    if (message.type !== "field" || this.#typing.leading) return;
    if (!message.takesText || !this.#shown.yours) return this.#stops(this.#typing.shuts());
    this.#shows({ secret: message.password === true });
    this.#typing.opens();
    this.fingers.keeps(this.#at);
  }

  /** The typing ended by itself, and the person reads when `lost` says that not all of it is in. */
  #stops(lost: boolean): void {
    this.#newer ||= lost;
    if (lost) this.#shows({ told: "cut" });
  }

  /** Sends what the person typed on the picture they see now. */
  #strikes(strike: Strike, answered: Answered): void {
    const { tab, drawn } = this.#shown;
    if (tab === undefined || drawn === undefined) return answered("oldPicture", true);
    // Any other key can lead to a field that lies elsewhere.
    if (strike.type === "key" && strike.key !== "Backspace") this.#at = undefined;
    this.#inputs.asks({ ...strike, tab: tab.id, picture: drawn.picture.number }, answered);
  }

  #taps(picture: Shows, place: Point): void {
    if (this.#shown.old || picture.tab !== this.#watching) return;
    this.#newer = false;
    const { atComputer } = this.#tools;
    // Else a second click that misses too would look like one nobody heard.
    if (atComputer === true && this.#shown.told !== "cut") this.#shows({ told: undefined });
    this.#typing.taps(() => {
      this.#at = place;
      this.#inputs.tap(picture, place);
    }, atComputer);
  }

  /** On a phone the line stays until now, as its room is the page's too, and a tap needs the page as
   * it was. */
  #became(became: Became | "listGone"): void {
    if (became === "listGone") this.#shows({ told: became });
    else if (became !== "sent") this.#shows({ told: TOLD[became] ?? "missed" });
    else if (!this.#newer) {
      const { tab } = this.#shown;
      if (tab !== undefined) this.#tools.cut.delete(tab.id);
      this.#shows({ told: undefined });
    }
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
