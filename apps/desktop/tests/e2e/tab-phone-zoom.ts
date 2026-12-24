// What tab-host.ts runs for phone-zoom.e2e.ts: a page the person zoomed on the computer, and a phone
// that finds everything on the picture alone, as the person's own does (ARCHITECTURE §8).
import { writeFileSync } from "node:fs";
import type { WebContents } from "electron";
import { inPhoneTab, type Opening } from "./tab-phone.ts";
import { seenOn } from "./tab-phone-viewer.ts";
import { liveOn, type Watcher, watcherOf } from "./tab-phone-watcher.ts";
import { inPage, type Run } from "./tab-press.ts";

const RED = [255, 0, 0] as const;
const GREEN = [0, 128, 0] as const;
const AT = "position: fixed; z-index: 9; left: 40px; width: 60px; height: 30px";

const LONG = '<p style="height: 900px; margin: 0"></p>';

/** A red button and a green list, with a blue list behind them that takes all that misses them. */
const DRAWS = `window.hit = [];
  document.body.insertAdjacentHTML("beforeend", \`
    <div id="rest" style="position: fixed; inset: 0; overflow: auto; background: blue">${LONG}</div>
    <button id="target" style="${AT}; top: 200px; border: 0; background: red"></button>
    <div id="list" style="${AT}; top: 100px; overflow: auto; scrollbar-width: none; background: green">${LONG}</div>\`);
  addEventListener("click", ({ target }) => hit.push(target.closest("[id]").id)); null`;
/** Which list scrolled, and how far, once it came to rest. */
const SCROLLED =
  "new Promise((done) => addEventListener('scrollend', ({ target }) => done([target.id, target.scrollTop]), { once: true, capture: true }))";

const sizeOf = ({ width, height }: ReturnType<Watcher["picture"]>) => [width, height];

/** Makes an input at the middle of `colour` on the last picture, and again while that is an old one. */
async function onColour(
  phone: Watcher,
  colour: typeof RED | typeof GREEN,
  makes: (at: ReturnType<typeof seenOn>, on: number) => Promise<string>,
): Promise<string> {
  const picture = phone.picture();
  const became = await makes(seenOn(picture, colour), picture.number);
  if (became !== "oldPicture") return became;
  while (phone.picture().number === picture.number) await phone.next("picture");
  return onColour(phone, colour, makes);
}

/** A tap and a scroll on a page at `zoom` that the phone holds. */
const uses = (opening: Opening, zoom: number) =>
  inPhoneTab(opening, async (tab) => {
    const { page } = tab;
    page.setZoomFactor(zoom);
    await inPage(page, DRAWS);
    const phone = watcherOf(liveOn(tab).live, tab);
    await phone.next("picture");
    await phone.seat.takes(page.id);
    const tap = await onColour(phone, RED, (at, on) => phone.makes({ type: "tap", ...at }, on));
    const size = sizeOf(phone.picture());
    const scrolled = inPage(page, SCROLLED);
    const scroll = await onColour(phone, GREEN, (at, on) =>
      phone.makes({ type: "scroll", ...at, byX: 0, byY: 100 }, on),
    );
    return { tap, hit: await inPage(page, "hit"), size, scroll, scrolled: await scrolled };
  });

/** The size of the picture of a page at `zoom` whose form waits, of which nothing else is known. */
const holds = (opening: Opening, zoom: number) =>
  inPhoneTab(opening, async (tab) => {
    const { page, waiting } = tab;
    page.setZoomFactor(zoom);
    const isHeld = new Promise<void>((done) => waiting.push(done));
    await sendsItself(page);
    await isHeld;
    const phone = watcherOf(liveOn(tab).live, tab);
    return sizeOf(await phone.next("picture"));
  });
const sendsItself = (page: WebContents) =>
  inPage(page, 'document.querySelector("form").requestSubmit(); null');

export async function phoneZoomOfTab({ page: address, result }: Run): Promise<void> {
  const opening: Opening = { address, place: "never-shown", reader: "later" };
  const at = async (zoom: number) => ({
    uses: await uses(opening, zoom),
    held: await holds(opening, zoom),
  });
  writeFileSync(result, JSON.stringify({ in: await at(1.25), out: await at(0.8) }));
}
