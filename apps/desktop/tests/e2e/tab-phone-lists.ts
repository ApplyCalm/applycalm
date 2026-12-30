// What tab-host.ts runs for phone-lists.e2e.ts: the drop-down lists a phone opens, whose options go
// to the phone while the list stays shut on the computer (ARCHITECTURE §8 and §4.4).
import { writeFileSync } from "node:fs";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { mayPost, personHandsBack } from "@applycalm/browser-engine/presses";
import {
  chooseFrom,
  focusTakes,
  listInFocus,
  type OpenList,
  tapOpens,
} from "@applycalm/browser-engine/remote-fields";
import { writeFromComputer } from "@applycalm/core/phone-link/messages";
import type { WebContents, WebFrameMain } from "electron";
import {
  DRAWN,
  inPhoneTab,
  middleOf,
  type Opening,
  otherSitesFrame,
  phones,
  placeInPage,
  type Point,
  tellFocus,
} from "./tab-phone.ts";
import { endOf } from "./tab-phone-sends.ts";
import { inPage, type Run } from "./tab-press.ts";

const named = (id: string) => `document.querySelector("#${id}")`;

/** Notes what the page hears, and whether a press on a list was kept from opening it. */
const HEARS = `window.events = []; for (const type of ["mousedown", "input", "change"])
  addEventListener(type, ({ target, defaultPrevented }) => events.push(type === "mousedown" ? [type, target.id, defaultPrevented] : [type, target.id])); null`;

/** Chooses from `list` as a phone that holds the tab does. */
const chooses = (page: WebContents, list: OpenList, option: number) =>
  chooseFrom(page, list, option, () => true);

const tapAt = (page: WebContents, at: Point) =>
  tapOpens(page, at, () => phones(page, { kind: "tap", ...at }));
const taps = async (page: WebContents, id: string) => tapAt(page, await middleOf(page, named(id)));

/** The list a tap on `id` opens, which has to be there. */
async function opensOn(page: WebContents, id: string): Promise<OpenList> {
  const { list } = await taps(page, id);
  if (list === undefined) throw new Error(`No list opened on ${id}`);
  return list;
}

const told = (list: OpenList | undefined) =>
  list === undefined ? null : { chosen: list.chosen, options: list.options, cut: list.cut };

const eachList = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await inPage(page, HEARS);
    const seen: Record<string, unknown> = {};
    for (const id of ["city", "shift", "tools", "off", "name"]) {
      const { answer, list } = await taps(page, id === "tools" ? "rake" : id);
      const types = await focusTakes(page);
      const focus = await inPage(page, "document.activeElement.id");
      seen[id] = { answer, list: told(list), types, focus };
    }
    return { seen, events: await inPage(page, "events") };
  });

/** A field for a password, also one that shows it, as a site's own eye button does. */
const secret = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    const kinds = [
      `${named("name")}.type = "password"; null`,
      `${named("name")}.type = "text"; ${named("name")}.autocomplete = "current-password"; null`,
    ];
    const seen: unknown[] = [];
    for (const kind of kinds) {
      await inPage(page, kind);
      const { answer } = await taps(page, "name");
      seen.push([answer, await focusTakes(page)]);
    }
    return seen;
  });

const eachChoice = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await inPage(page, HEARS);
    const list = await opensOn(page, "city");
    const pressed = mayPost(page, Date.now());
    const answers = [
      await chooses(page, list, 1),
      await chooses(page, list, 9),
      await chooses(page, list, 3),
    ];
    const counts = mayPost(page, Date.now());
    // The same option again is no change, as at the computer.
    answers.push(await chooses(page, list, 3));
    const value = await inPage(page, `${named("city")}.value`);
    const focused = await listInFocus(page);
    return {
      pressed,
      answers,
      counts,
      value,
      focused: told(focused)?.chosen,
      events: await inPage(page, "events"),
    };
  });

/** What a choice of `option` in the list `id` gets once `change` came between it and the list. */
const later = (
  opening: Opening,
  change: (page: WebContents) => Promise<unknown>,
  { id, option } = { id: "city", option: 0 },
) =>
  inPhoneTab(opening, async ({ page }) => {
    const list = await opensOn(page, id);
    await change(page);
    const answer = await chooses(page, list, option);
    return [answer, await inPage(page, `${named(id)}?.value ?? null`)];
  });

/** The page hides an option, or the group it stands in, that the phone still shows. */
const hidden = async (opening: Opening) => ({
  option: await later(opening, (page) =>
    inPage(page, `${named("city")}.options[1].hidden = true; null`),
  ),
  undrawn: await later(opening, (page) =>
    inPage(page, `${named("city")}.options[1].style.display = "none"; null`),
  ),
  group: await later(
    opening,
    (page) => inPage(page, `${named("shift")}.querySelector("optgroup").hidden = true; null`),
    { id: "shift", option: 1 },
  ),
});

/** What a phone gets of a list of `count` options that are each called `label` and their number. */
const long = (opening: Opening, count: number, label: string) =>
  inPhoneTab(opening, async ({ page }) => {
    await inPage(
      page,
      `${named("city")}.innerHTML = Array.from({ length: ${count} }, (_, at) => "<option>" + at + ${JSON.stringify(label)}).join(""); ${named("city")}.style.width = "100px"; ${named("city")}.selectedIndex = ${count - 1}; null`,
    );
    const { id, options, chosen, cut } = await opensOn(page, "city");
    const list = { id, options, chosen, cut };
    const { bytes } = writeFromComputer({ type: "choices", tab: page.id, list });
    return {
      some: options.length > 1000,
      all: options.length === count,
      chosen,
      cut,
      fits: bytes.length < 1_100_000,
    };
  });

/** What a choice gets when `change` comes once it is on its way, before the page hears of it. */
const between = (opening: Opening, change: (page: WebContents) => void) =>
  inPhoneTab(opening, async ({ page }) => {
    const list = await opensOn(page, "city");
    const going = chooses(page, list, 0);
    change(page);
    return [await going, await inPage(page, `${named("city")}.value`)];
  });

/** What a choice gets when its phone leaves once it is on its way. */
const left = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    const list = await opensOn(page, "city");
    let holds = true;
    const going = chooseFrom(page, list, 0, () => holds);
    holds = false;
    return [await going, await inPage(page, `${named("city")}.value`)];
  });

/** The options the page has now are others, or it is another page, or the hands on it changed. */
const changed = async (opening: Opening) => ({
  relabelled: await later(opening, (page) =>
    inPage(page, `${named("city")}.options[1].label = "Paris"; null`),
  ),
  // The option's own words stay, and the heading it stands under is another.
  regrouped: await later(
    opening,
    (page) => inPage(page, `${named("shift")}.querySelector("optgroup").label = "Nights"; null`),
    { id: "shift", option: 1 },
  ),
  replaced: await later(opening, (page) =>
    inPage(
      page,
      `${named("city")}.innerHTML = "<option>Oslo</option><option>Paris</option>"; null`,
    ),
  ),
  removed: await later(opening, (page) => inPage(page, `${named("city")}.remove(); null`)),
  turnedOff: await later(opening, (page) => inPage(page, `${named("city")}.disabled = true; null`)),
  otherList: await later(opening, (page) => opensOn(page, "shift")),
  otherPage: await later(opening, async (page) => {
    await page.loadURL(`${opening.address}?next`);
    await inPage(page, DRAWN);
  }),
  handedBack: await later(opening, async (page) => personHandsBack(page)),
  agents: await later(opening, async (page) => agentDrives(page, () => undefined)),
  handedBackBetween: await between(opening, personHandsBack),
  leftBetween: await left(opening),
  agentsBetween: await between(opening, (page) => void agentDrives(page, () => undefined)),
});

/** A form that sends itself on the choice is held, though the tap that opened the list counted. */
const sends = (opening: Opening) =>
  inPhoneTab(opening, async (tab) => {
    const list = await opensOn(tab.page, "start");
    return endOf(tab, () => chooses(tab.page, list, 1));
  });

/** The same in a frame from another site, whose list no script of the page's reaches. */
const framed = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    await inPage(
      page,
      `new Promise((done) => { const one = document.querySelector("iframe"); one.addEventListener("load", () => done(true), { once: true }); one.src = new URL("/phone-lists", one.src).href; })`,
    );
    // A frame in a tab out of sight draws only once the page has the focus.
    await tellFocus(page);
    const frame: WebFrameMain = otherSitesFrame(page);
    await frame.executeJavaScript(`${HEARS}; ${DRAWN}`);
    const at = await placeInPage(page, await middleOf(frame, named("city")));
    const { answer, list } = await tapAt(page, at);
    if (list === undefined) throw new Error("No list opened in the frame");
    const chosen = await chooses(page, list, 0);
    const byKey = told(await listInFocus(page))?.chosen;
    const field = await middleOf(frame, `(${named("name")}.type = "password", ${named("name")})`);
    await tapAt(page, await placeInPage(page, field));
    const types = await focusTakes(page);
    return {
      answer,
      chosen,
      byKey,
      types,
      value: await frame.executeJavaScript(`${named("city")}.value`),
      events: await frame.executeJavaScript("events"),
    };
  });

export async function phoneListsOfTab({ page: address, result }: Run): Promise<void> {
  const opening: Opening = { address, place: "never-shown", reader: "nobody" };
  const seen = {
    each: await eachList(opening),
    secret: await secret(opening),
    chosen: await eachChoice(opening),
    changed: await changed(opening),
    hidden: await hidden(opening),
    long: {
      labels: await long(opening, 5000, "大".repeat(290)),
      many: await long(opening, 5001, ""),
      whole: await long(opening, 5000, ""),
    },
    sends: await sends(opening),
    framed: await framed({ ...opening, address: new URL("/employer", address).href }),
  };
  writeFileSync(result, JSON.stringify(seen));
}
