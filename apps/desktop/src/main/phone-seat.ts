// One connection of an allowed phone to the live tab (ARCHITECTURE §8): the tab it watches, the
// pictures it was sent and its inputs, one after another. An input names a picture by its number,
// and this alone knows what that picture showed. A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { phoneAnswersBox, phoneBoxOf, phoneHearsBoxes } from "@applycalm/browser-engine/boxes";
import { loadHeld } from "@applycalm/browser-engine/held";
import {
  chooseFrom,
  focusTakes,
  listInFocus,
  type OpenList,
  tapOpens,
} from "@applycalm/browser-engine/remote-fields";
import {
  forgetTap,
  keyRefused,
  markPicture,
  type Picture,
  type RemoteAnswer,
  type RemoteInput,
  remotePress,
} from "@applycalm/browser-engine/remote-press";
import type { Became, FromWatcher } from "@applycalm/core/phone-link/live-tab";
import type { ComputerEnd } from "@applycalm/core/phone-link/link";
import type { WebContents } from "electron";
import { oneAtATime } from "./one-at-a-time.ts";
import type { PhoneLive, WatchedTab } from "./phone-live.ts";

/**
 * What a picture showed, or that the tab held a form then. Chromium says nothing of such a page, so
 * nobody can tell what is where on it. That picture is to read before Send it, and takes no input.
 */
type Mark = Picture | "held";

/** Sends pictures of a tab, each once the one before it was seen. */
export type WatchTab = (
  page: WebContents,
  watching: {
    readonly mark: (page: WebContents) => Promise<Mark | undefined>;
    readonly picture: (picture: {
      readonly number: number;
      readonly mark: Mark;
      readonly width: number;
      readonly height: number;
      readonly jpeg: Uint8Array;
    }) => void;
    readonly ended: () => void;
  },
) => {
  readonly seen: (number: number) => void;
  readonly renew: () => void;
  readonly leave: () => void;
};

export interface SeatOptions {
  readonly tell: (message: Parameters<ComputerEnd["send"]>[0]) => void;
  /** Whether the person still allows the phone, on this connection. */
  readonly still: () => boolean;
  readonly failed: (error: unknown) => void;
}

type Input = Exclude<FromWatcher, { readonly type: "watch" | "unwatch" | "seen" }>;
type OnPicture = Extract<Input, { readonly picture: number }>;

/** What this connection watches now. */
interface Watched extends WatchedTab {
  readonly viewer: ReturnType<WatchTab>;
  readonly stopBoxes: () => void;
  /** What each of the last pictures an input counts on showed, by its number here. */
  readonly marks: Map<number, Picture>;
  /** The picture on its way, by its number here and there. */
  sent: { readonly number: number; readonly theirs: number } | undefined;
  /** How many documents the tab had and the page's size, by the last picture. */
  document: number;
  size: string | undefined;
  /** The drop-down list on the phone, and the page's message there. */
  list: OpenList | undefined;
  box: number | undefined;
}

// A tap comes on the picture on show or the one before, as the next is on its way.
const MARKS_KEPT = 8;
/** More inputs than a person makes while one is under way. The next is refused. */
const MOST_WAITING = 32;

/** What the phone hears of an input. An "altered" text is "sent", and the field did not keep it. */
type Ended = Became | "altered";

const BECAME = {
  sent: "sent",
  altered: "altered",
  unheard: "unheard",
  "not-ready": "notReady",
  "old-picture": "oldPicture",
  "other-tab": "otherTab",
  "agents-tab": "agentsTab",
  "tap-first": "tapFirst",
  "no-control": "noControl",
  gone: "gone",
} as const satisfies Record<string, Ended>;

export class PhoneSeat {
  readonly #live: PhoneLive;
  readonly #watchTab: WatchTab;
  readonly #options: SeatOptions;
  readonly #inputs = oneAtATime();
  #waiting = 0;
  #watched: Watched | undefined;
  #size: { readonly width: number; readonly height: number } | undefined;
  /** What the phone heard last of its control, and how many pictures this connection had. */
  #control: string | undefined;
  #pictures = 0;
  /** A phone's connection ends as its app goes to the back, so it is looked at until it says so. */
  #looking = true;

  constructor(live: PhoneLive, watchTab: WatchTab, options: SeatOptions) {
    this.#live = live;
    this.#watchTab = watchTab;
    this.#options = options;
  }

  /** The size of the phone's screen, in the page's own pixels. */
  get size() {
    return this.#size;
  }

  /** Whether the person's own setup keeps every phone off the tabs. */
  get ownSetup(): boolean {
    return this.#live.locked() === "ownSetup";
  }

  /** Whether the person has the app on this phone before them, as it said last. */
  get looking(): boolean {
    return this.#looking;
  }

  looks(now: boolean): undefined {
    this.#looking = now;
  }

  hear(message: FromWatcher): void {
    if (message.type === "watch") this.#watch(message);
    else if (message.type === "unwatch") this.#leave();
    else if (message.type === "seen") this.#seen(message.picture);
    // The tap that opened a page's message can wait for its answer.
    else if (message.type === "answerBox") void this.#answers(message);
    else if (this.#waiting >= MOST_WAITING) this.#say(message, "notReady");
    else {
      this.#waiting += 1;
      void this.#inputs
        .inTurn(() => this.#answers(message))
        .finally(() => (this.#waiting -= 1))
        .catch(this.#options.failed);
    }
  }

  /** The connection ended, or the person removed the phone. */
  end(): void {
    this.#leave();
    this.#live.leaves(this);
  }

  /** Whether the phone is still allowed and watches this very tab. */
  isAt({ tab, page }: WatchedTab): boolean {
    return this.#options.still() && this.#watched?.tab === tab && this.#watched.page === page;
  }

  /** The control of `page` ended, whichever way. */
  lost(page: WebContents): void {
    forgetTap(page);
  }

  /** Whether the phone may touch the tab `tab` now, for `application` where one is named. */
  holds(tab: number, application?: number): boolean {
    const watched = this.#watched;
    if (watched?.tab !== tab || !this.isAt(watched)) return false;
    if (application !== undefined && watched.application !== application) return false;
    return this.#live.holds(this, watched);
  }

  /** Whether the phone may touch a tab of `application` now. */
  holdsOneOf(application: number): boolean {
    const watched = this.#watched;
    return watched !== undefined && this.holds(watched.tab, application);
  }

  /** Back, Forward or Reload in the tab `tab`, and whether this phone may move it now. */
  async moves(tab: number, how: "back" | "forward" | "reload"): Promise<boolean> {
    return this.holds(tab) && this.#live.move(tab, how);
  }

  /** The person's Take control on the phone, and whether it has the tab. */
  takes(tab: number): Promise<boolean> {
    return this.#inputs.inTurn(async () => {
      const watched = this.#watched;
      if (watched?.tab !== tab || !this.isAt(watched) || this.#live.locked() !== null) return false;
      return this.holds(tab) || this.#live.take(this, watched);
    });
  }

  /** The person gives the tab back on the phone, so it holds nothing from here on. */
  givesBack(): void {
    this.#live.release(this, "taken");
    this.look();
  }

  /** Tells the phone what changed about the tab it watches. */
  look(): void {
    const watched = this.#watched;
    if (watched === undefined) return;
    const now = this.#live.find(watched.tab);
    if (now?.application !== watched.application || now.page !== watched.page) {
      this.#leave();
      this.#options.tell({ type: "unwatched", tab: watched.tab });
      return;
    }
    const { tab } = watched;
    const yours = this.holds(tab);
    const control = { type: "control", tab, yours, locked: this.#live.locked() } as const;
    const text = JSON.stringify(control);
    if (text === this.#control) return;
    this.#control = text;
    this.#options.tell(control);
  }

  #watch({ tab, width, height }: Extract<FromWatcher, { readonly type: "watch" }>): void {
    this.#size = { width, height };
    if (this.#watched?.tab === tab && this.#live.find(tab)?.page === this.#watched.page) {
      this.#live.resize(this);
      this.#watched.viewer.renew();
      return;
    }
    this.#leave();
    const found = this.#live.find(tab);
    if (found === undefined) {
      this.#options.tell({ type: "unwatched", tab });
      return;
    }
    const mine = (): Watched | undefined =>
      this.#watched?.viewer === viewer ? this.#watched : undefined;
    const viewer = this.#watchTab(found.page, {
      mark: async (page) => (loadHeld(page, 0) ? "held" : markPicture(page)),
      picture: (picture) => this.#shows(mine(), picture),
      ended: () => {
        if (mine() === undefined) return;
        this.#leave();
        this.#options.tell({ type: "unwatched", tab });
      },
    });
    const stopBoxes = phoneHearsBoxes(found.page, () => this.#tellBox(mine()));
    const none = { size: undefined, sent: undefined, list: undefined, box: undefined };
    this.#watched = { ...found, viewer, stopBoxes, marks: new Map(), document: 0, ...none };
    this.look();
    this.#tellBox(this.#watched);
  }

  #leave(): void {
    const watched = this.#watched;
    if (watched === undefined) return;
    watched.viewer.leave();
    watched.stopBoxes();
    this.#live.release(this, this.#options.still() ? "gone" : "taken");
    this.#watched = undefined;
    this.#control = undefined;
  }

  #shows(
    watched: Watched | undefined,
    {
      number: theirs,
      mark,
      width,
      height,
      jpeg,
    }: Parameters<Parameters<WatchTab>[1]["picture"]>[0],
  ): void {
    if (watched === undefined || !this.#options.still()) return;
    this.#pictures += 1;
    const number = this.#pictures;
    watched.sent = { number, theirs };
    if (mark !== "held") {
      watched.document = mark.loads;
      watched.marks.set(number, mark);
    }
    watched.marks.delete(number - MARKS_KEPT);
    const size = `${width} ${height}`;
    // This one's mark can have the size before, on which no tap goes in, so another picture follows.
    if (watched.size !== undefined && watched.size !== size) watched.viewer.renew();
    watched.size = size;
    const { tab, document } = watched;
    this.#options.tell({ type: "picture", number, width, height, tab, document, jpeg });
  }

  #seen(number: number): void {
    const { sent, viewer } = this.#watched ?? {};
    if (sent?.number === number) viewer?.seen(sent.theirs);
  }

  #tellBox(watched: Watched | undefined): void {
    if (watched === undefined) return;
    const box = watched.page.isDestroyed() ? undefined : phoneBoxOf(watched.page);
    if (box?.id === watched.box) return;
    watched.box = box?.id;
    const { tab } = watched;
    if (box === undefined) return this.#options.tell({ type: "box", tab, box: null });
    const { id, kind, words: message, site } = box;
    const said = { id, kind, message, ...(site === undefined ? {} : { site }) };
    this.#options.tell({ type: "box", tab, box: said });
  }

  #say({ id }: Input, became: Ended): void {
    const altered = { type: "input", id, became: "sent", kept: false } as const;
    this.#options.tell(became === "altered" ? altered : { type: "input", id, became });
  }

  /** Carries out `input`, says what became of it, and then what the page wants next. */
  async #answers(input: Input): Promise<void> {
    let became: Ended;
    try {
      became = await this.#became(input);
    } catch (error) {
      this.#options.failed(error);
      became = "notReady";
    }
    this.#say(input, became);
    const watched = this.#watched;
    watched?.viewer.renew();
    if (watched === undefined || became !== "sent") return;
    if (input.type !== "tap" && input.type !== "key" && input.type !== "choose") return;
    const takes = await focusTakes(watched.page);
    if (this.#watched !== watched) return;
    const field = { type: "field", tab: watched.tab, takesText: takes !== "none" } as const;
    this.#options.tell(takes === "password" ? { ...field, password: true } : field);
  }

  async #became(input: Input): Promise<Ended> {
    const watched = this.#watched;
    if (watched?.tab !== input.tab || !this.isAt(watched)) return "otherTab";
    const locked = this.#live.locked();
    if (locked !== null) return locked;
    if (!this.holds(input.tab)) return this.#withoutControl(watched, input);
    if (input.type === "answerBox")
      return phoneAnswersBox(watched.page, input.box, input.ok) ? "sent" : "gone";
    if (input.type === "choose") return this.#chooses(watched, input);
    const made = watched.marks.get(input.picture);
    return made === undefined ? "oldPicture" : this.#presses(watched, made, input);
  }

  /** The first tap on a tab the agent fills takes it, and touches nothing. */
  async #withoutControl(watched: Watched, input: Input): Promise<Became> {
    if (!this.#live.agentFills(watched)) return "noControl";
    if (input.type !== "tap") return "agentsTab";
    const made = watched.marks.get(input.picture);
    const now = await markPicture(watched.page);
    if (made === undefined || now === undefined) return "oldPicture";
    const same = made.application === now.application && made.turns === now.turns;
    if (!same || made.loads !== now.loads) return "oldPicture";
    return (await this.#live.take(this, watched)) ? "took" : "noControl";
  }

  async #presses(watched: Watched, made: Picture, input: OnPicture): Promise<Ended> {
    const sends = (what: RemoteInput) =>
      remotePress(watched.page, made, what, () => this.#has(watched));
    if (input.type === "text") return this.#said(await sends({ kind: "text", text: input.text }));
    if (input.type === "key") return this.#strikes(watched, made, input.key);
    const { x, y } = input;
    if (input.type === "scroll") {
      const { byX: right, byY: down } = input;
      return this.#said(await sends({ kind: "scroll", x, y, right, down }));
    }
    const tap = () => sends({ kind: "tap", x, y });
    const { answer, list } = await tapOpens(watched.page, { x, y }, tap);
    this.#offers(watched, list);
    return this.#said(answer);
  }

  /** Whether the phone still holds the tab it watched as its input came, and never left it since. */
  #has(watched: Watched): boolean {
    return this.#watched === watched && this.holds(watched.tab);
  }

  /** What the phone hears of `answer`. */
  #said(answer: RemoteAnswer | "gone"): Ended {
    return (answer === "no-control" ? this.#live.locked() : null) ?? BECAME[answer];
  }

  async #strikes(
    watched: Watched,
    made: Picture,
    key: Extract<Input, { readonly type: "key" }>["key"],
  ): Promise<Ended> {
    const { page } = watched;
    const holds = () => this.#has(watched);
    const refused = keyRefused(page, made, key);
    if (refused !== undefined) return this.#said(refused);
    // Each of these would open the list on the computer alone.
    const opens = key === "Enter" || key === "ArrowUp" || key === "ArrowDown";
    const list = opens ? await listInFocus(page) : undefined;
    if (list === undefined)
      return this.#said(await remotePress(page, made, { kind: "key", key }, holds));
    // The page was asked meanwhile: the phone may hold nothing by now, or the page have moved on.
    const late = holds() ? keyRefused(page, made, key) : "no-control";
    if (late !== undefined) return this.#said(late);
    this.#offers(watched, list);
    return "sent";
  }

  async #chooses(
    watched: Watched,
    { list: id, option }: Extract<Input, { readonly type: "choose" }>,
  ): Promise<Ended> {
    const { list, page } = watched;
    if (list?.id !== id) return "gone";
    this.#offers(watched, undefined);
    return this.#said(await chooseFrom(page, list, option, () => this.#has(watched)));
  }

  /** Shows `list` on the phone, or closes the one there. */
  #offers(watched: Watched, list: OpenList | undefined): void {
    if (this.#watched !== watched || watched.list === list) return;
    watched.list = list;
    const { tab } = watched;
    if (list === undefined) return this.#options.tell({ type: "choices", tab, list: null });
    const { id, options, chosen, cut } = list;
    this.#options.tell({ type: "choices", tab, list: { id, options, chosen, cut } });
  }
}
