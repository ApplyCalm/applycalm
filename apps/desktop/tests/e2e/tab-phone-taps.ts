// What tab-host.ts runs for phone-stream.e2e.ts too: a tap and text made on the pictures that the
// stream gives, each marked for the one way in of a phone's input (remote-press.ts).
import { writeFileSync } from "node:fs";
import { markPicture, type RemoteInput, remotePress } from "@applycalm/browser-engine/remote-press";
import {
  FIRST,
  inPhoneTab,
  middleOf,
  otherSitesFrame,
  type PhoneTab,
  type Reader,
  scrollsTo,
} from "./tab-phone.ts";
import { SECOND, type Watcher, watchesWith } from "./tab-phone-viewer.ts";
import { tapIn } from "./tab-phone-stale.ts";
import { inPage, type Run } from "./tab-press.ts";

/** A picture whose mark was taken after this began, though one was on its way. */
async function renewed<Mark>({ viewer, news, pictures }: Watcher<Mark>) {
  for (let turn = 0; turn < 2; turn += 1) {
    const came = news();
    viewer.renew();
    await came;
  }
  return markOfLast(pictures);
}

function markOfLast<Mark>(pictures: Watcher<Mark>["pictures"]): Mark {
  const last = pictures.at(-1);
  if (last === undefined) throw new Error("No picture came");
  return last.mark;
}

/** Taps a field and types in it, each on the last picture that the person has of a page at rest. */
async function tapsAndTypes({ page }: PhoneTab, framed: boolean) {
  const within = framed ? otherSitesFrame(page) : page;
  await scrollsTo(within, FIRST);
  const own: RemoteInput = { kind: "tap", ...(await middleOf(within, FIRST)) };
  const tap = framed ? await tapIn(page, otherSitesFrame(page)) : own;
  const watcher = watchesWith(page, true, markPicture);
  await watcher.next();
  await inPage(page, SECOND);
  const first = markOfLast(watcher.pictures);
  const tapped = await remotePress(page, first, tap);
  // The tap may have changed the page, so the picture it was made on is an old one.
  const again = await remotePress(page, first, tap);
  const later = await remotePress(page, await renewed(watcher), tap);
  const typed = await remotePress(page, await renewed(watcher), { kind: "text", text: "Mira" });
  const value: unknown = await within.executeJavaScript(`${FIRST}.value`);
  watcher.viewer.leave();
  return { tapped, again, later, typed, value };
}

export async function phoneTapsOfTab({ page: address, result }: Run): Promise<void> {
  const taps = (path: string, reader: Reader) =>
    inPhoneTab({ address: new URL(path, address).href, place: "never-shown", reader }, (tab) =>
      tapsAndTypes(tab, path !== address),
    );
  const seen = {
    own: await taps(address, "later"),
    framed: await taps("/employer", "later"),
    // The agent's reader has the debugger, and knows the frames already.
    beside: await taps("/employer", "agent"),
  };
  writeFileSync(result, JSON.stringify(seen));
}
