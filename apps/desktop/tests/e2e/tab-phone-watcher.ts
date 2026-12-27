// A phone at the live tab of a real page (ARCHITECTURE §8), for the runs of tab-host.ts: the app's
// own seat and rule of control, with what the app says of its turns and settings set by the test.
import { watchTab } from "@applycalm/browser-engine/pictures";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { FromWatcher } from "@applycalm/core/phone-link/live-tab";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import { Schema } from "effect";
import { type LiveApp, PhoneLive } from "../../src/main/phone-live.ts";
import type { PhoneSeat, SeatOptions } from "../../src/main/phone-seat.ts";
import type { BrowserActivity } from "../../src/shared/job.ts";
import { middleOf, type PhoneTab, placeOn, type Point } from "./tab-phone.ts";

export const JOB = 7;
export const PHONE = { width: 390, height: 400 };

type Told = Parameters<SeatOptions["tell"]>[0];
type Of<K extends FromComputer["type"]> = Extract<Told, { readonly type: K }>;
/** An input as a test names it. The phone adds its number, the tab and the last picture. */
type Input = Exclude<FromWatcher, { readonly type: "watch" | "unwatch" | "seen" }>;
type Bare<I> = I extends unknown ? Omit<I, "id" | "tab" | "picture"> : never;
type Named = { readonly id: number; readonly tab: number; readonly picture: number };

const isInput = Schema.is(Schema.Union(FromWatcher));
/** `input` as the phone sends it, which its own schema takes. */
function whole(input: Bare<Input>, named: Named): FromWatcher {
  const { id, tab } = named;
  const onPicture = input.type === "choose" || input.type === "answerBox" ? { id, tab } : named;
  const message: unknown = { ...input, ...onPicture };
  if (!isInput(message)) throw new Error(`The phone cannot send ${JSON.stringify(input)}`);
  return message;
}

/** The app around the tab, as the test sets it. */
export interface Around {
  activity: BrowserActivity;
  ownSetup: boolean;
  points: boolean;
  /** How often the phone took the tab from the agent. */
  taken: number;
  /** Each Back, Forward and Reload, and whether it was the phone's tab that moved. */
  readonly moved: (readonly [string, boolean])[];
}

export function liveOn({ page, controls }: PhoneTab) {
  const around: Around = {
    activity: "idle",
    ownSetup: false,
    points: false,
    taken: 0,
    moved: [],
  };
  tabOwners.bindPrimary(page.id, JOB);
  const named = { id: page.id, title: "", address: "", visit: 1 };
  const state = { title: "", address: "", canGoBack: false, canGoForward: false, loading: false };
  const app: LiveApp = {
    tabs: () => [
      {
        application: tabOwners.ownerOf(page.id) ?? 0,
        state: { ...state, look: "system", shown: 0, tabs: [named] },
      },
    ],
    pageOf: (id) => (id === page.id && !page.isDestroyed() ? page : undefined),
    show: () => controls.show(0),
    move: async (id, how) => void around.moved.push([how, id === page.id]),
    sizeFor: controls.sizeFor,
    points: () => around.points,
    activity: () => around.activity,
    takeControl: async () => {
      around.taken += 1;
      around.activity = "person";
    },
    ownSetup: () => around.ownSetup,
    watchTab,
  };
  return { live: new PhoneLive(app), around };
}

export interface Watcher {
  readonly seat: PhoneSeat;
  /** The last picture that came. */
  readonly picture: () => Of<"picture">;
  /** The next message of this kind that was not taken yet, once it comes. */
  readonly next: <K extends Told["type"]>(type: K) => Promise<Of<K>>;
  /** Whether a message of this kind came that was not taken yet. */
  readonly has: (type: Told["type"]) => boolean;
  /** What became of `input` on the picture `on`, or on the last one. */
  readonly makes: (input: Bare<Input>, on?: number) => Promise<string>;
  /** Whether the field with the focus kept `text`, once it went in on the last picture. */
  readonly keeps: (text: string) => Promise<boolean>;
  /** What `make` gives on the last picture, or on the next one while it is an old one. */
  readonly fresh: (make: (on: Of<"picture">) => Promise<string>) => Promise<string>;
  /** Taps what is at the place of the page that `where` gives. */
  readonly tapsOn: (where: () => Promise<Point>) => Promise<string>;
  /** Taps the middle of what `script` gives. */
  readonly taps: (script: string) => Promise<string>;
}

/** What the phone heard, and what waits for the next of it. */
function heardBy() {
  const told: Told[] = [];
  let news = Promise.withResolvers<void>();
  const isOf =
    <K extends Told["type"]>(type: K) =>
    (message: Told): message is Of<K> =>
      message.type === type;
  return {
    adds: (message: Told) => {
      told.push(message);
      news.resolve();
      news = Promise.withResolvers();
    },
    more: () => news.promise,
    has: (type: Told["type"]) => told.some(isOf(type)),
    next: async <K extends Told["type"]>(type: K): Promise<Of<K>> => {
      for (;;) {
        const found = told.find(isOf(type));
        if (found !== undefined) {
          told.splice(told.indexOf(found), 1);
          return found;
        }
        await news.promise;
      }
    },
  };
}

/** A phone that watches the tab, and says of each picture at once that it arrived. */
export function watcherOf(live: PhoneLive, { page }: PhoneTab, still = () => true): Watcher {
  const { adds, more, has, next } = heardBy();
  let last: Of<"picture"> | undefined;
  let id = 0;
  const seat = live.sit({
    tell: (message) => {
      if (message.type === "picture") {
        last = message;
        seat.hear({ type: "seen", picture: last.number });
      }
      adds(message);
    },
    still,
    failed: (error) => {
      throw error;
    },
  });
  const picture = () => {
    if (last === undefined) throw new Error("No picture came");
    return last;
  };
  const answerTo = async (input: Bare<Input>, on: number) => {
    id += 1;
    seat.hear(whole(input, { id, tab: page.id, picture: on }));
    for (;;) {
      const answer = await next("input");
      if (answer.id === id) return answer;
    }
  };
  const makes: Watcher["makes"] = async (input, on = picture().number) =>
    (await answerTo(input, on)).became;
  const keeps: Watcher["keeps"] = async (text) => {
    const { became, kept = true } = await answerTo({ type: "text", text }, picture().number);
    if (became !== "sent") throw new Error(`The text is ${became}`);
    return kept;
  };
  const after = async (number: number): Promise<void> => {
    if (picture().number > number) return;
    await more();
    await after(number);
  };
  const fresh: Watcher["fresh"] = async (make) => {
    const on = picture();
    const became = await make(on);
    if (became !== "oldPicture") return became;
    await after(on.number);
    return fresh(make);
  };
  const tapsOn: Watcher["tapsOn"] = (where) =>
    fresh(async (on) =>
      makes({ type: "tap", ...(await placeOn(page, on, await where())) }, on.number),
    );
  const taps: Watcher["taps"] = (script) => tapsOn(() => middleOf(page, script));
  seat.hear({ type: "watch", tab: page.id, ...PHONE });
  return { seat, picture, next, has, makes, keeps, fresh, tapsOn, taps };
}
