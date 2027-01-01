// The phone app's own code on a phone the desktop allowed, for the app's end-to-end tests: its
// connection, its live page and its fingers. The test draws each picture at once, as no screen does.
import assert from "node:assert/strict";
import type { Locator } from "playwright-core";
import type { KeyPair } from "@applycalm/core/phone-link/crypto";
import type { Invite } from "@applycalm/core/phone-link/invite";
import type { Became } from "@applycalm/core/phone-link/live-tab";
import type { Clock } from "@applycalm/core/phone-side/clock";
import { KeptComputer } from "@applycalm/core/phone-side/kept";
import { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import type { Finger } from "@applycalm/core/phone-side/live/fingers";
import { scaleOf, type Point } from "@applycalm/core/phone-side/live/lie";
import { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { START } from "@applycalm/core/phone-side/live/typed";
import { LiveTabs } from "@applycalm/core/phone-side/live/tabs";
import { TestBox } from "../../../../packages/core/tests/phone-side/test-box.ts";
import { CvDesk } from "../../../mobile/src/jobs/cv-desk.ts";
import type { CvShown } from "../../../mobile/src/jobs/open-cv.ts";
import { testCrypto, testDigest } from "../../../mobile/tests/link/test-crypto.ts";
import { atTestEnd } from "./at-test-end.ts";
import { until } from "./until.ts";

export const clock: Clock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  steady: () => performance.now(),
};
const now = () => performance.now();
type Shown = (what: string, fits: (shown: PageShown) => boolean) => Promise<PageShown>;

/** The middle of what `target` shows, by its share of what the tab shows. */
async function shareOf(target: Locator): Promise<Point> {
  const [box, page] = await Promise.all([
    target.boundingBox(),
    target.page().evaluate(() => ({ width: innerWidth, height: innerHeight })),
  ]);
  assert.ok(box !== null, "The page shows no such thing");
  return { x: (box.x + box.width / 2) / page.width, y: (box.y + box.height / 2) / page.height };
}

/** Keeps the number of each tap that `link` sends. */
function tapsOf(link: PhoneLink): readonly number[] {
  const taps: number[] = [];
  const { tell } = link;
  const tells: PhoneLink["tell"] = (message) => {
    if (message.type === "tap") taps.push(message.id);
    tell(message);
  };
  Object.defineProperty(link, "tell", { value: tells });
  return taps;
}

interface Answers {
  readonly taps: readonly number[];
  readonly became: ReadonlyMap<number, Became>;
}

/** What the person's fingers do on the picture of `page`, in a room they can change. `became` is
 * what the computer said of each tap and all else they did so far. */
function handOn(page: LivePage, { taps, became }: Answers) {
  const { fingers } = page;
  let room = { width: 390, height: 640 };
  /** Where the finger goes for `share` of the picture before the person, at its zoom. */
  const fingerAt = ({ x, y }: Point): Finger => {
    const picture = page.shown().drawn?.picture;
    assert.ok(picture !== undefined, "The phone has no picture");
    const lie = fingers.lie();
    const scale = scaleOf(lie, room, picture);
    return { id: 1, x: lie.x + x * picture.width * scale, y: lie.y + y * picture.height * scale };
  };
  const tapsOnce = async (target: Locator) => {
    const finger = fingerAt(await shareOf(target));
    const { x, y } = finger;
    assert.ok(x >= 0 && y >= 0 && x < room.width && y < room.height, `No finger at ${x}, ${y}`);
    fingers.touches([finger], now());
    fingers.touches([], now());
  };
  /** Taps `target` once, and gives what the computer says of it. */
  const answerTo = async (target: Locator) => {
    const before = taps.length;
    await tapsOnce(target);
    // The tap goes out behind the letters before it, which get answers of their own.
    return until("the word of the tap", () => became.get(taps[before] ?? -1));
  };
  return {
    sized: (size: typeof room) => {
      room = size;
      page.sized(size);
    },
    tapsOnce,
    answerTo,
    /** Taps `target` until `done`, as a person does who reads that a tap did not go in. */
    taps: (target: Locator, done: () => Promise<boolean>) =>
      until("the tap to go in", async () => {
        if ((await answerTo(target)) !== "sent") return undefined;
        await until("what the tap did", async () => ((await done()) ? true : undefined));
        return true;
      }),
    /** Two fingers go apart around `target` until the picture is twice as large. */
    zoomsTo: async (target: Locator) => {
      const { x, y } = fingerAt(await shareOf(target));
      const pinch = (apart: number) => [
        { id: 1, x: x - apart, y },
        { id: 2, x: x + apart, y },
      ];
      fingers.touches(pinch(30), now());
      fingers.touches(pinch(60), now());
      fingers.touches([], now());
    },
    /** One finger goes `far` up in small steps, and rests before it lifts. */
    drags: (far: number) => {
      const from = { id: 1, x: room.width / 2, y: room.height - 20 };
      const began = now();
      for (let step = 0; step <= 10; step += 1)
        fingers.touches([{ ...from, y: from.y - (far * step) / 10 }], began + step * 10);
      fingers.touches([], began + 1000);
    },
  };
}

/** The phone's keyboard, which changes the text of the app's own field as a real one does. */
export const keyboardOf = (page: LivePage) => ({
  /** One letter after another, faster than the page takes them. */
  types: (text: string) => {
    for (const letter of text) page.types((page.shown().typing ?? START) + letter);
  },
  /** Puts `word` in place of the last `letters`, as a keyboard that corrects does. */
  corrects: (letters: number, word: string) =>
    page.types((page.shown().typing ?? START).slice(0, -letters) + word),
  presses: page.presses,
  /** Backspace in a field with nothing typed in it since the tap. */
  takesBack: () => page.types(""),
});

/** The app on the phone whose key is `own`, connected. Each application has its page of its own. */
export async function startPhone(own: KeyPair, invite: Invite) {
  const safe = new TestBox();
  const { key, hosts, port } = invite;
  await new KeptComputer(safe).write({ ownKey: own.privateKey, key, hosts, port });
  const link = new PhoneLink({ crypto: testCrypto, digest: testDigest, clock }, safe);
  atTestEnd(() => link.back());
  const taps = tapsOf(link);
  const tabs = new LiveTabs(link, clock);
  const cut = new Set<number>();
  const became = new Map<number, Became>();
  link.onMessage((message) => {
    if (message.type === "input") became.set(message.id, message.became);
  });
  /** Puts the live page of `application` before the person. */
  const opensPage = async (application: string) => {
    const page = new LivePage(application, { link, tabs, clock, now, cut });
    page.listen(() => {
      const { coming } = page.shown();
      if (coming !== undefined) queueMicrotask(() => page.drew(coming.key));
    });
    const shown: Shown = (what, fits) =>
      until(what, () => (fits(page.shown()) ? page.shown() : undefined));
    const hand = handOn(page, { taps, became });
    hand.sized({ width: 390, height: 640 });
    page.watched(true);
    await until("the connection", () => link.isOpen() || undefined);
    await shown("the first picture", ({ drawn }) => drawn !== undefined);
    return {
      ...hand,
      page,
      shown,
      /** Taps the field `target` and gives the phone's keyboard, which takes room from the page. */
      opensKeyboard: async (target: Locator) => {
        await hand.taps(target, async () => page.shown().typing !== undefined);
        page.sized({ width: 390, height: 300 }, true);
        return keyboardOf(page);
      },
      closesKeyboard: () => {
        page.stopsTyping();
        hand.sized({ width: 390, height: 640 });
      },
    };
  };
  await link.start();
  return { link, opensPage };
}

/** Opens the app on the phone whose key is `own`, with `application` before the person. */
export async function openApp(own: KeyPair, invite: Invite, application: string) {
  const { link, opensPage } = await startPhone(own, invite);
  const open = await opensPage(application);
  return {
    ...open,
    link,
    close: () => {
      open.page.watched(false);
      link.back();
    },
  };
}

/** The phone app with an application before the person. */
export type App = Awaited<ReturnType<typeof openApp>>;

/** The CV `id` as the person has it open on the phone, and a wait for what it shows at rest. */
export function opensCv(link: PhoneLink, id: string) {
  const cv = new CvDesk(link).cv(id);
  cv.listen(() => undefined);
  const settled = (what: string, fits: (shown: CvShown) => boolean = () => true) =>
    until(what, () => {
      const shown = cv.shown();
      return !shown.old && shown.sending === undefined && fits(shown) ? shown : undefined;
    });
  return { cv, settled };
}
