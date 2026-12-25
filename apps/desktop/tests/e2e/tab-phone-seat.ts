// What tab-host.ts runs for phone-seat.e2e.ts: who may touch the live tab from a phone, every way
// that ends, and what each input then gets (ARCHITECTURE §8 and §4.4).
import { writeFileSync } from "node:fs";
import { dropForms } from "@applycalm/browser-engine/held";
import { personHandsBack } from "@applycalm/browser-engine/presses";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import type { CallName } from "@applycalm/core/phone-link/messages";
import type { Schema } from "effect";
import type { WebContents } from "electron";
import { phoneAsker, Refused } from "../../src/main/asker.ts";
import { PhoneCalls } from "../../src/main/phone-calls.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { drawsNothing } from "./tab-phone-boxes.ts";
import { inPhoneTab, LISTENS, type Opening, type PhoneTab, tellFocus } from "./tab-phone.ts";
import { endOf } from "./tab-phone-sends.ts";
import { type Around, JOB, liveOn, type Watcher, watcherOf } from "./tab-phone-watcher.ts";
import { inPage, type Run } from "./tab-press.ts";

const HEADING = 'document.querySelector("h1")';
const NAME = 'document.querySelector("#name")';
const CITY = 'document.querySelector("#city")';
const WORDS = "Mira صباح 大阪";
const PAGE_SENDS = 'document.querySelector("form").requestSubmit(); null';

interface Seated extends PhoneTab {
  readonly around: Around;
  readonly live: ReturnType<typeof liveOn>["live"];
  readonly phone: Watcher;
  /** Whether the person still allows the phone. */
  readonly allowed: { still: boolean };
}

/** Runs `body` with a phone that watches the tab, once it has a first picture. */
const seated = <A>(opening: Opening, body: (tab: Seated) => Promise<A>) =>
  inPhoneTab(opening, async (tab) => {
    await inPage(tab.page, LISTENS);
    const { live, around } = liveOn(tab);
    const allowed = { still: true };
    const phone = watcherOf(live, tab, () => allowed.still);
    await phone.next("picture");
    return body({ ...tab, live, around, phone, allowed });
  });

const heard = (page: WebContents) => inPage(page, "window.heard");
/** How wide the page is once it drew, which takes the debugger the phone's pictures may have let go. */
const widthOf = async (page: WebContents) => {
  const free = !page.debugger.isAttached();
  if (free) page.debugger.attach("1.3");
  await tellFocus(page);
  const width = await inPage(page, "innerWidth");
  if (free) page.debugger.detach();
  return width;
};
const controlOf = async (phone: Watcher) => {
  const { yours, locked } = await phone.next("control");
  return [yours, locked];
};

/** Takes the tab the phone watches, and reads that it did. */
async function holds({ phone, page }: Seated) {
  await phone.next("control");
  const took = await phone.seat.takes(page.id);
  return [took, await controlOf(phone)];
}

const uses = (opening: Opening) =>
  seated(opening, async (tab) => {
    const { page, phone } = tab;
    const first = await phone.next("control");
    const without = await phone.taps(NAME);
    const untouched = await heard(page);
    const took = await phone.seat.takes(page.id);
    const held = await controlOf(phone);
    const width = await widthOf(page);
    const tap = await phone.taps(NAME);
    const { takesText, password } = await phone.next("field");
    const typed = await phone.makes({ type: "text", text: WORDS });
    const erased = await phone.makes({ type: "key", key: "Backspace" });
    const value = await inPage(page, `${NAME}.value`);
    const never = await phone.makes({ type: "tap", x: 5, y: 5 }, 4000);
    return {
      first: [first.yours, first.locked],
      without,
      untouched,
      took,
      held,
      width,
      tap,
      takesText,
      password: password ?? null,
      typed,
      erased,
      value,
      never,
    };
  });

/** What the phone hears of a field that keeps its text, of one that cuts it, and of a password. */
const fields = (opening: Opening) =>
  seated(opening, async (tab) => {
    const { page, phone } = tab;
    await holds(tab);
    await phone.taps(NAME);
    await phone.next("field");
    const kept = [await phone.keeps("Noor "), await phone.keeps("\u0635\u0628\u0627\u062d")];
    await inPage(page, `${NAME}.maxLength = 11; null`);
    kept.push(await phone.keeps("Haddad"));
    const value = await inPage(page, `${NAME}.value`);
    // The page writes what it gets in its own way.
    await inPage(
      page,
      `${NAME}.value = ""; ${NAME}.oninput = ({ target }) => (target.value = target.value.toUpperCase()); null`,
    );
    kept.push(await phone.keeps("mira"));
    await inPage(page, `${NAME}.type = "password"; null`);
    await phone.taps(NAME);
    const { takesText, password } = await phone.next("field");
    return { kept, value, password: [takesText, password] };
  });

/**
 * Takes the tab, runs `end`, and gives what the phone heard, what a tap then gets, whether the page
 * heard it, and the width of the tab.
 */
const ended = (opening: Opening, end: (tab: Seated) => unknown) =>
  seated(opening, async (tab) => {
    const { page, phone } = tab;
    await holds(tab);
    await end(tab);
    tab.live.look();
    const before = await heard(page);
    // On the last picture alone, as no more come to a phone that is gone.
    const tap = await phone.makes({ type: "tap", x: 5, y: 5 });
    const touched = (await heard(page)) !== before;
    return { tap, touched, holds: phone.seat.holds(page.id), width: await widthOf(page) };
  });

const turnedOff = ({ allowed }: Seated) => (allowed.still = false);
const ends = async (opening: Opening) => ({
  unwatched: await ended(opening, ({ phone }) => phone.seat.hear({ type: "unwatch" })),
  removed: await ended(opening, (tab) => {
    turnedOff(tab);
    tab.phone.seat.end();
  }),
  gone: await ended(opening, ({ phone }) => phone.seat.end()),
  ownSetup: await ended(opening, ({ around }) => (around.ownSetup = true)),
  agent: await ended(
    opening,
    ({ around }) => (around.activity = { application: String(JOB + 1), turnId: 3 }),
  ),
  reading: await ended(opening, ({ around }) => (around.activity = "reading")),
  handedBack: await ended(opening, ({ page }) => personHandsBack(page)),
  otherJob: await ended(opening, ({ page }) => tabOwners.bindPrimary(page.id, JOB + 1)),
  givenBack: await ended(opening, ({ phone }) => phone.seat.givesBack()),
  otherPhone: await ended(opening, async (tab) => {
    const other = watcherOf(tab.live, tab);
    await other.next("picture");
    await other.seat.takes(tab.page.id);
    other.seat.end();
  }),
});

/** Pointing at a field on the computer locks the tab for a while, and takes it from no phone. */
const points = (opening: Opening) =>
  seated(opening, async (tab) => {
    const { around, live, page, phone } = tab;
    const steps: unknown[] = [await holds(tab)];
    const turns = async (on: boolean) => {
      around.points = on;
      live.look();
      steps.push([await controlOf(phone), await phone.taps(HEADING), await heard(page)]);
    };
    await turns(true);
    await turns(false);
    around.points = true;
    steps.push(await phone.seat.takes(page.id));
    return steps;
  });

/** Whether a form the page sends itself leaves after the phone's tap, once `end` ran between. */
const sends = (opening: Opening, end: (tab: Seated) => unknown) =>
  seated(opening, async (tab) => {
    const { page, phone } = tab;
    await holds(tab);
    const sent = await endOf(tab, async () => {
      const tap = await phone.taps(HEADING);
      await end(tab);
      tab.live.look();
      await inPage(page, PAGE_SENDS);
      return tap;
    });
    return [sent.gave, sent.end];
  });

const presses = async (opening: Opening) => ({
  held: await sends(opening, () => undefined),
  lost: await sends(opening, ({ phone }) => phone.seat.end()),
  removed: await sends(opening, (tab) => {
    turnedOff(tab);
    tab.phone.seat.end();
  }),
  ownSetup: await sends(opening, ({ around }) => (around.ownSetup = true)),
  givenBack: await sends(opening, ({ phone }) => phone.seat.givesBack()),
});

/** The agent fills the tab: only a tap on what it shows now takes it, and it touches nothing. */
const fromAgent = (opening: Opening) =>
  seated(opening, async (tab) => {
    const { around, page, phone } = tab;
    around.activity = { application: String(JOB), turnId: 3 };
    const typed = await phone.makes({ type: "text", text: WORDS });
    const old = phone.picture().number;
    personHandsBack(page);
    const late = await phone.makes({ type: "tap", x: 5, y: 5 }, old);
    const before = around.taken;
    const first = await phone.taps(NAME);
    const untouched = await heard(page);
    const second = await phone.taps(NAME);
    around.activity = { application: String(JOB + 1), turnId: 4 };
    tab.live.look();
    const others = await phone.makes({ type: "tap", x: 5, y: 5 });
    const takes = await phone.seat.takes(page.id);
    return { typed, late, before, first, untouched, taken: around.taken, second, others, takes };
  });

/** A list and a message of the page go to the phone and are answered there. */
const answers = (opening: Opening) =>
  seated(opening, async (tab) => {
    const { page, phone } = tab;
    await holds(tab);
    const tap = await phone.taps(CITY);
    const { list } = await phone.next("choices");
    if (list === null) throw new Error("The tap opened no list");
    const labels = list.options.map(({ label }) => label);
    const chose = await phone.makes({ type: "choose", list: list.id, option: 3 });
    const closed = await phone.next("choices");
    const again = await phone.makes({ type: "choose", list: list.id, option: 0 });
    const entered = await phone.makes({ type: "key", key: "Enter" });
    const byKey = await phone.next("choices");
    const value = await inPage(page, `${CITY}.value`);
    await inPage(page, "setTimeout(() => (window.said = confirm('Leave?'))); null");
    const { box } = await phone.next("box");
    const id = box?.id ?? 0;
    const said = [
      await phone.makes({ type: "answerBox", box: id + 1, ok: true }),
      await phone.makes({ type: "answerBox", box: id, ok: true }),
      await phone.makes({ type: "answerBox", box: id, ok: false }),
    ];
    const over = await phone.next("box");
    return {
      tap,
      labels,
      chose,
      closed: closed.list,
      again,
      entered,
      chosen: byKey.list?.chosen,
      value,
      box: [box?.kind, box?.message],
      said,
      over: over.box,
      page: await inPage(page, "window.said"),
    };
  });

/** The page's own answer to `script`, which Chromium gives nobody else while a form waits. */
const asked = (page: WebContents, script: string): Promise<unknown> =>
  page.mainFrame.executeJavaScript(script);

/** The pictures of a tab go on while it holds a form. They are to read: nothing on one counts. */
const holdsForm = (opening: Opening) =>
  inPhoneTab(opening, async (tab) => {
    const { page, waiting } = tab;
    await inPage(page, LISTENS);
    const isHeld = new Promise<void>((done) => waiting.push(done));
    await inPage(page, PAGE_SENDS);
    await isHeld;
    // The person opens the tab once they heard that a form waits.
    const phone = watcherOf(liveOn(tab).live, tab);
    const first = await phone.next("picture");
    const took = await phone.seat.takes(page.id);
    const tap = await phone.makes({ type: "tap", x: 5, y: 5 });
    const typed = await phone.makes({ type: "text", text: WORDS });
    let last = await phone.next("picture");
    while (last.width === first.width) last = await phone.next("picture");
    // The page's own clock still changes what it shows.
    await asked(page, `document.body.style.background = "teal"; null`);
    const changed = await phone.next("picture");
    const late = await phone.makes({ type: "tap", x: 5, y: 5 });
    const untouched = await asked(page, "window.heard");
    dropForms();
    const back = await phone.taps(HEADING);
    return {
      size: [first.width, first.height],
      took,
      tap,
      typed,
      resized: last.width,
      isAnother: !Buffer.from(changed.jpeg).equals(last.jpeg),
      late,
      untouched,
      back,
    };
  });

const noWorkspace = () => Promise.reject(new Error("These calls read nothing"));

/** The calls on a tab, as phone-calls.ts lets a phone make them, with what each then ran. */
const calls = (opening: Opening) =>
  seated(opening, async (tab) => {
    const { around, page, phone } = tab;
    const { seat } = phone;
    const made = new PhoneCalls();
    const ran: unknown[] = [];
    for (const name of ["handBack", "sendHeldForm"] as const)
      made.serve(CHANNELS[name], async (input, asker) => {
        const may = [asker.holds(page.id), asker.holds(page.id + 1), seat.holds(page.id)];
        ran.push([name, input ?? null, may]);
      });
    const caller = { asker: phoneAsker(() => true, 1), seat };
    const call = async (name: CallName, input: Schema.Json) => {
      ran.length = 0;
      around.moved.length = 0;
      try {
        await made.make({ name, input }, caller, noWorkspace);
        return [name, ...ran, ...around.moved];
      } catch (error) {
        return [
          name,
          error instanceof Refused ? "refused" : String(error),
          ...ran,
          ...around.moved,
        ];
      }
    };
    const own = {
      tab: page.id,
      application: String(JOB),
      form: "4f0c1a52-9d3e-4b7a-8c60-2e5d9b1f7a34",
    };
    const all = async () => {
      const seen = [];
      for (const name of ["reload", "goBack", "goForward", "sendHeldForm", "handBack"] as const)
        seen.push(await call(name, own));
      return seen;
    };
    return {
      before: await all(),
      other: await call("takeControl", { tab: page.id + 1 }),
      takes: await call("takeControl", own),
      // The form and the Hand back of another application, whose tab this is not.
      others: [
        await call("sendHeldForm", { ...own, application: String(JOB + 1) }),
        await call("handBack", { ...own, application: String(JOB + 1) }),
      ],
      during: await all(),
      // Hand back took the tab from the phone.
      after: await all(),
    };
  });

export async function phoneSeatOfTab({ page: address, result }: Run): Promise<void> {
  drawsNothing();
  const opening: Opening = { address, place: "never-shown", reader: "later" };
  const seen = {
    uses: await uses(opening),
    fields: await fields(opening),
    ends: await ends(opening),
    points: await points(opening),
    presses: await presses(opening),
    fromAgent: await fromAgent(opening),
    answers: await answers(opening),
    holdsForm: await holdsForm(opening),
    calls: await calls(opening),
  };
  writeFileSync(result, JSON.stringify(seen));
}
