// What tab-host.ts runs for phone-stream.e2e.ts: the engine's stream of a tab's pictures, for each
// way the app's window can be, while the agent's reader comes and goes and for a slow viewer.
import { writeFileSync } from "node:fs";
import { pageReaderFor } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";
import { inPhoneTab, type PhoneTab, placeIn } from "./tab-phone.ts";
import { inPage, type Run } from "./tab-press.ts";
import { FRAME_FIELD } from "./tab-scheme.ts";
import {
  moves,
  numberIn,
  numbers,
  rests,
  shows,
  takes,
  until,
  watches,
} from "./tab-phone-viewer.ts";

// Enough drawings that a picture out of its time shows.
const MANY = 25;
/** Ends after a second by the page's own clock, in which a page that rests gives no picture. */
const SECOND = "new Promise((done) => setTimeout(() => done(true), 1000))";
const seenAs = (page: WebContents) => inPage(page, "document.visibilityState");

/** Pictures of a page that moves and then rests, for a viewer that takes each at once. */
async function quickViewer({ page }: PhoneTab) {
  await numbers(page);
  const before = [await seenAs(page), page.debugger.isAttached()];
  const watcher = watches(page, true);
  await watcher.next();
  await moves(page);
  const started = performance.now();
  const old = await takes(watcher, MANY);
  const rate = Math.round((MANY * 1000) / (performance.now() - started));
  await until(watcher, await rests(page));
  await inPage(page, SECOND);
  const resting = watcher.pictures.length;
  await inPage(page, SECOND);
  const more = watcher.pictures.length - resting;
  const inOrder = watcher.pictures.every(({ number }, index) => number === index + 1);
  const during = [await seenAs(page), page.debugger.isAttached()];
  // Nothing drew, and the viewer asks again, as after an input that changed nothing it can see.
  watcher.viewer.renew();
  await watcher.news();
  const renewed = watcher.pictures.length - resting - more;
  watcher.viewer.leave();
  return { old, more, inOrder, renewed, before, during, rate };
}

/** A viewer that says nothing of a picture gets no other, and then the page as it is by then. */
async function slowViewer({ page }: PhoneTab) {
  await numbers(page);
  const watcher = watches(page, false);
  await watcher.next();
  for (let number = 1; number <= 12; number += 1) await shows(page, number);
  // The number of a picture it never got changes nothing.
  watcher.viewer.seen(7);
  await inPage(page, SECOND);
  const waiting = watcher.pictures.length;
  watcher.viewer.seen(1);
  const newest = numberIn(await watcher.next());
  await inPage(page, SECOND);
  const all = watcher.pictures.length;
  watcher.viewer.leave();
  return { waiting, newest, all };
}

/** The agent's reader comes and goes twice while the page moves and the viewer watches. */
async function agentBeside({ page }: PhoneTab) {
  await numbers(page);
  await moves(page);
  const watcher = watches(page, true);
  const old = [await takes(watcher, 5)];
  const reads: (string | boolean)[] = [];
  for (let turn = 0; turn < 2; turn += 1) {
    const reader = pageReaderFor(page);
    const read = await reader.snapshot();
    // The form is in a frame from another site, which the reader hears of only when it is told.
    reads.push("read" in read && read.read.tree.includes(FRAME_FIELD));
    old.push(await takes(watcher, 5));
    await reader.close();
    old.push(await takes(watcher, 5));
  }
  watcher.viewer.leave();
  // What came before the viewer left is all there is, though the page moves on.
  const all = watcher.pictures.length;
  await inPage(page, SECOND);
  const after = [watcher.pictures.length - all, page.debugger.isAttached(), await seenAs(page)];
  return { old, reads, after };
}

export async function phoneStreamOfTab({ page: address, result }: Run): Promise<void> {
  const place = placeIn(address);
  const tab = <A>(page: string, body: (tab: PhoneTab) => Promise<A>) =>
    inPhoneTab({ address: page, place, reader: "later" }, body);
  const seen = {
    quick: await tab(address, quickViewer),
    slow: await tab(address, slowViewer),
    agent: await tab(new URL(`/employer#${place}`, address).href, agentBeside),
  };
  writeFileSync(result, JSON.stringify(seen));
}
