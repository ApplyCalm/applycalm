// What tab-host.ts runs for boxes.e2e.ts: which of a page's boxes tell the agent their words
// (ARCHITECTURE §4.3). No box is drawn (page-boxes.ts).
import { once } from "node:events";
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { WebContents } from "electron";
import { casesOfTab, opens, pressIn, reads, type Tab } from "./tab-box-steps.ts";
import { inPage, type Run } from "./tab-press.ts";

/** Reads the page, and gives the act that presses its Next, which opens a box. */
async function nextOf({ reader, run }: Tab) {
  const read = await reader.snapshot();
  const seen = [...elementsOf("read" in read ? read.read.tree : "")];
  const ref = seen.find(([, { name }]) => name === "Next")?.[0] ?? "";
  const ended = new AbortController().signal;
  const scope = { folder: dirname(run.result), confirmedSites: [run.page], ended };
  return () => actTab(reader, scope, { kind: "click", ref });
}

/** What the act that opens the page's box tells, and the next two reads. */
async function says(tab: Tab, query: string) {
  await opens(tab, query);
  const next = await nextOf(tab);
  return [await next(), await reads(tab), await reads(tab)];
}

const plain = (tab: Tab) => says(tab, "");
/** A field nobody filled, a hidden one, one only its autocomplete tells of, and one now gone. */
const empty = (tab: Tab) => says(tab, "?field=passport");
const birth = (tab: Tab) => says(tab, "?field=birth");
const hidden = (tab: Tab) => says(tab, "?field=hidden");
const gone = (tab: Tab) => says(tab, "?field=passport&says=gone");
const kept = (tab: Tab) => says(tab, "?field=password&says=kept");

/** The person's `value` in the field only they fill, which the page then says another way. */
async function typed(tab: Tab, value: string, how: string) {
  await opens(tab, `?field=password&says=${how}`);
  await inPage(tab.page, `document.querySelector("#theirs input").value = "${value}"; null`);
  const next = await nextOf(tab);
  return [await next(), await reads(tab)];
}

const digits = (tab: Tab) => typed(tab, "1990", "digits");
const letters = (tab: Tab) => typed(tab, "ab1x", "letters");

/** Once `page`, or a frame of it, shows the page of boxes.html. */
const movedOn = (page: WebContents) =>
  new Promise<void>((done) => {
    page.on("did-frame-navigate", (_event, address) => {
      if (new URL(address).pathname === "/boxes") done();
    });
  });

/** The page leaves once it has said its words. */
async function movedAway(tab: Tab) {
  await opens(tab, "?says=leaves");
  const next = await nextOf(tab);
  const moved = movedOn(tab.page);
  await next();
  await moved;
  return reads(tab);
}

/** So does a frame of a page that stays. */
async function frameMoved(tab: Tab) {
  const moved = movedOn(tab.page);
  await opens(tab, "?frame=leaves");
  await moved;
  return reads(tab);
}

/** The opening ends at the page's document, and the box of its frame comes as the frame loads. */
async function withFrame(tab: Tab, query: string) {
  await opens(tab, query);
  if (tab.page.isLoading()) await once(tab.page, "did-stop-loading");
  return reads(tab);
}

/** A frame that stays tells its words, and one with no site of its own tells none. */
const frameStays = (tab: Tab) => withFrame(tab, "?frame=stays");
const fromNowhere = (tab: Tab) => withFrame(tab, "?nowhere");

/** The person used the page since the agent's last read, so it may say what they did there. */
async function usedSince(tab: Tab) {
  await opens(tab);
  const next = await nextOf(tab);
  await pressIn(tab.page);
  return [await next(), await reads(tab)];
}

/** A read that fails, as one a box of the person's holds, leaves the words to the next. */
async function failedRead(tab: Tab) {
  await opens(tab);
  const next = await nextOf(tab);
  await next();
  tab.person = true;
  await inPage(tab.page, 'setTimeout(() => alert("For the person")); null');
  const box = await tab.boxes.next();
  tab.person = false;
  const failed = await reads(tab);
  box.answer(true);
  return [failed, await reads(tab)];
}

/** Calls sent at once run in their order, and each tells what came by its own turn. */
async function atOnce(tab: Tab) {
  await opens(tab);
  const next = await nextOf(tab);
  return Promise.all([reads(tab), next(), next(), reads(tab), next()]);
}

export const boxWordsOfTab = (run: Run): Promise<void> =>
  casesOfTab(run, {
    plain,
    empty,
    hidden,
    birth,
    gone,
    kept,
    digits,
    letters,
    movedAway,
    frameMoved,
    frameStays,
    fromNowhere,
    usedSince,
    failedRead,
    atOnce,
  });
