// What tab-host.ts runs for phone-windows.e2e.ts: pictures of the tab for the phone, with and
// without the agent's reader on it, for each way the app's window can be meanwhile.
import { writeFileSync } from "node:fs";
import { Option, Schema } from "effect";
import type { WebContents } from "electron";
import { inPhoneTab, type PhoneTab, placeIn, tellFocus } from "./tab-phone.ts";
import { inPage, type Run } from "./tab-press.ts";

const JPEG = { format: "jpeg", quality: 60 };
// The page moves all the time, as one with a spinner does.
const MOVES =
  'document.head.append(Object.assign(document.createElement("style"), { textContent: "@keyframes go { to { transform: translateX(200px); } } h1 { animation: go 1s infinite alternate; }" })); null';
// How many times the page draws in one second by its own clock, which runs while it is hidden.
const DRAWS =
  "new Promise((done) => { let draws = 0; const draw = () => { draws += 1; requestAnimationFrame(draw); }; requestAnimationFrame(draw); setTimeout(() => done(draws), 1000); })";

const Picture = Schema.Struct({ sessionId: Schema.Number, data: Schema.String });
const readPicture = Schema.decodeUnknownOption(Picture);

interface Stream {
  readonly pictures: () => number;
  readonly stop: () => Promise<void>;
}

/** Asks the tab for pictures, and says that each came only when `answers`. */
async function streamOf(page: WebContents, answers: boolean): Promise<Stream> {
  const { debugger: debuggee } = page;
  let pictures = 0;
  const heard = (_event: unknown, method: string, params: unknown) => {
    if (method !== "Page.screencastFrame") return;
    pictures += 1;
    const { sessionId } = Option.getOrThrow(readPicture(params));
    if (answers) void debuggee.sendCommand("Page.screencastFrameAck", { sessionId });
  };
  debuggee.on("message", heard);
  await debuggee.sendCommand("Page.startScreencast", JPEG);
  return {
    pictures: () => pictures,
    stop: async () => {
      await debuggee.sendCommand("Page.stopScreencast");
      debuggee.off("message", heard);
    },
  };
}

/** How many pictures a second of a page that moves gives. */
async function inOneSecond(page: WebContents, answers: boolean): Promise<number> {
  const stream = await streamOf(page, answers);
  await inPage(page, DRAWS);
  await stream.stop();
  return stream.pictures();
}

/** How many single pictures the debugger gives in a second, each asked for once the last came. */
async function shotsInOneSecond(page: WebContents): Promise<number> {
  const until = performance.now() + 1000;
  let shots = 0;
  while (performance.now() < until) {
    await page.debugger.sendCommand("Page.captureScreenshot", JPEG);
    shots += 1;
  }
  return shots;
}

async function picturesOf({ page }: PhoneTab, told: boolean) {
  await inPage(page, MOVES);
  if (told) await tellFocus(page);
  return {
    answered: await inOneSecond(page, true),
    unanswered: await inOneSecond(page, false),
    draws: await inPage(page, DRAWS),
  };
}

/** A single picture right after a stream: whether it came within a second, and once Electron drew. */
async function afterStream(page: WebContents) {
  let came = false;
  const asked = async () => {
    await page.debugger.sendCommand("Page.captureScreenshot", JPEG);
    came = true;
  };
  const shot = asked();
  await inPage(page, DRAWS);
  const alone = came;
  await page.capturePage();
  await shot;
  return { alone, drawn: came };
}

export async function phonePicturesOfTab({ page: address, result }: Run): Promise<void> {
  const place = placeIn(address);
  const open = (reader: "nobody" | "agent") => ({ address, place, reader });
  const seen = {
    untold: await inPhoneTab(open("nobody"), (tab) => picturesOf(tab, false)),
    told: await inPhoneTab(open("nobody"), async (tab) => ({
      ...(await picturesOf(tab, true)),
      shot: await afterStream(tab.page),
      shots: await shotsInOneSecond(tab.page),
    })),
    agent: await inPhoneTab(open("agent"), (tab) => picturesOf(tab, false)),
  };
  writeFileSync(result, JSON.stringify(seen));
}

/** What the phone's stream and the agent's reader do to each other on the tab's one debugger. */
export async function phoneShareOfTab({ page: address, result }: Run): Promise<void> {
  const place = "never-shown";
  // The phone holds the debugger, and the agent's reader comes after it.
  const phoneFirst = await inPhoneTab({ address, place, reader: "nobody" }, ({ reader }) =>
    reader.snapshot().then(
      (read) => Object.keys(read),
      (cause: unknown) => String(cause),
    ),
  );
  // The agent's reader closes, as at the end of a turn, while the phone watches.
  const agentFirst = await inPhoneTab(
    { address, place, reader: "agent" },
    async ({ page, reader }) => {
      await inPage(page, MOVES);
      // The agent's reader answers each picture, and an answer of ours could outlive the debugger.
      const stream = await streamOf(page, false);
      await inPage(page, DRAWS);
      const during = stream.pictures() > 0;
      await reader.close();
      return { during, attached: page.debugger.isAttached() };
    },
  );
  writeFileSync(result, JSON.stringify({ phoneFirst, agentFirst }));
}
