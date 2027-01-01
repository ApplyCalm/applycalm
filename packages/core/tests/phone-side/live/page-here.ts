// A phone with an application's page before it, against the real connection. The test plays the
// computer, and draws each picture when it says so.
import type { FromPhone } from "../../../src/phone-link/messages.ts";
import type { Became, Picture } from "../../../src/phone-link/live-tab.ts";
import type { Finger } from "../../../src/phone-side/live/fingers.ts";
import { LivePage } from "../../../src/phone-side/live/live-page.ts";
import type { PageShown } from "../../../src/phone-side/live/page-shown.ts";
import { LiveTabs } from "../../../src/phone-side/live/tabs.ts";
import { type Here, here, paired } from "../phone-here.ts";
import { type Guest, until } from "../test-computer.ts";

export const TAB = {
  id: 5,
  application: "7",
  title: "Shop manager",
  address: "https://jobs.example/apply",
};
export const OTHER = { ...TAB, id: 6, title: "Privacy", address: "https://jobs.example/privacy" };
/** The tab of another application, which no part of this page may show. */
const THEIRS = { ...TAB, id: 9, application: "8" };
const bar = (tab: number) => ({ tab, canGoBack: true, canGoForward: false, loading: false });
export const SIZE = { width: 390, height: 600 };

type Told = Exclude<FromPhone, { readonly type: "pair" | "unpair" }>;

export interface Watching {
  readonly at: Here;
  readonly tabs: LiveTabs;
  readonly page: LivePage;
  readonly guest: Guest;
  /** Waits until the screen shows something `fits` takes. */
  readonly shown: (fits: (shown: PageShown) => boolean) => Promise<PageShown>;
}

export const names = (guest: Guest, onShow: number, ...tabs: (typeof TAB)[]) =>
  guest.end.send({ type: "browserState", tabs: [THEIRS, ...tabs], shown: [bar(9), bar(onShow)] });

/** What the computer hears of `type` as its `count`th on this connection. */
export const hears = <Type extends Told["type"]>(guest: Guest, type: Type, count = 1) =>
  until(
    () =>
      guest.heard.filter(
        (message): message is Extract<Told, { readonly type: Type }> => message.type === type,
      )[count - 1],
  );

export const holds = (guest: Guest, yours: boolean, tab = 5) =>
  guest.end.send({ type: "control", tab, yours, locked: null });

/** The last picture each phone was sent, and the last one before an input went into the page. */
const made = new WeakMap<Guest, { newest: number; changed: number }>();
const madeFor = (guest: Guest) => made.get(guest) ?? { newest: 0, changed: 0 };

/** The computer says what became of `input`. As the real one does, it refuses a tap on a picture
 * from before the last input that went in. */
export function says(
  guest: Guest,
  { id, type, picture = Infinity }: { id: number; type?: string; picture?: number },
  wanted: Became = "sent",
) {
  const now = madeFor(guest);
  const old = type === "tap" && picture <= now.changed;
  const became = wanted === "sent" && old ? "oldPicture" : wanted;
  if (became === "sent" && type !== "answerBox") made.set(guest, { ...now, changed: now.newest });
  return guest.end.send({ type: "input", id, became });
}

/** The computer sends picture `number`, and the phone draws it. */
export async function pictures(
  { page, shown }: Watching,
  guest: Guest,
  change: Partial<Picture> = {},
): Promise<void> {
  const jpeg = new Uint8Array([1, 2, 3]);
  const picture = { type: "picture", number: 1, tab: 5, document: 1, ...SIZE, jpeg } as const;
  made.set(guest, { ...madeFor(guest), newest: change.number ?? 1 });
  await guest.end.send({ ...picture, ...change });
  const { coming } = await shown((now) => now.coming !== undefined);
  if (coming !== undefined) page.drew(coming.key);
}

const finger = (x: number, y: number): Finger => ({ id: 1, x, y });
export function taps({ page: { fingers } }: Watching, x: number, y: number): void {
  fingers.touches([finger(x, y)], 0);
  fingers.touches([], 10);
}
/** A finger goes `far` up from the middle and rests there. */
export function drags({ page: { fingers } }: Watching, far: number): void {
  fingers.touches([finger(100, 300)], 0);
  fingers.touches([finger(100, 300 - far)], 10);
}

/** The person holds the tab and tapped a field of it at 100 across and 500 down. */
export const onField = (body: (now: Watching) => Promise<void>): Promise<void> =>
  watching(async (now) => {
    const { guest, shown } = now;
    await holds(guest, true);
    await pictures(now, guest);
    await shown(({ yours }) => yours);
    taps(now, 100, 500);
    await says(guest, await hears(guest, "tap"));
    await guest.end.send({ type: "field", tab: 5, takesText: true });
    await shown(({ typing }) => typing !== undefined);
    await body(now);
  });

/** The page of application 7 with one tab, before its first picture. */
export const watching = (
  body: (now: Watching) => Promise<void>,
  atComputer = false,
): Promise<void> =>
  here(async (at) => {
    const guest = await paired(at);
    const tabs = new LiveTabs(at.link, at.clock);
    const page = new LivePage("7", { ...at, tabs, now: () => 0, cut: new Set(), atComputer });
    const shown = (fits: (now: PageShown) => boolean) =>
      until(() => (fits(page.shown()) ? page.shown() : undefined));
    page.sized(SIZE);
    page.watched(true);
    await names(guest, 5, TAB);
    try {
      await body({ at, tabs, page, guest, shown });
    } finally {
      page.watched(false);
    }
  });
