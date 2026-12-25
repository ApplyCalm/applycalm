// What tab-host.ts runs for tab-recorded.e2e.ts: turns of an agent in recorded.html, whose colour
// says what it shows, with the app's own recorder on their tab. Each case waits until the recorder
// was given a picture of what it must not keep, so an empty recording proves something.
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { watchTab } from "@applycalm/browser-engine/pictures";
import { nativeImage } from "electron";
import type { TabRun } from "../../src/main/job-browser.ts";
import { recorded, type RecordedTurn } from "../../src/main/tab-recorder.ts";
import { casesOfTab, pressIn, type Tab } from "./tab-box-steps.ts";
import { inPage, type Run } from "./tab-press.ts";

/** The colours of recorded.html, as Electron's bitmaps have them: blue, green and red. */
const COLOURS = {
  blue: [255, 0, 0],
  green: [0, 128, 0],
  red: [0, 0, 255],
  yellow: [0, 255, 255],
  white: [255, 255, 255],
} as const;

/**
 * What a picture shows, by the nearest colour to one near its last pixel. JPEG and the screen's own
 * colours change it, green and red the most.
 */
function colourOf(jpeg: Uint8Array): string {
  const pixels = nativeImage.createFromBuffer(Buffer.from(jpeg)).toBitmap();
  const at = pixels.length - 4 * 20;
  const off = (colour: readonly number[]) =>
    colour.reduce((sum, part, nth) => sum + Math.abs((pixels[at + nth] ?? 0) - part), 0);
  const [nearest] = Object.entries(COLOURS).toSorted(([, one], [, other]) => off(one) - off(other));
  return nearest?.[0] ?? "none";
}

/** The engine's pictures, and the colours the recorder was given of them until it left. */
function watchedColours() {
  const given: string[] = [];
  const state = { left: false };
  const leaves = Promise.withResolvers<void>();
  let came = Promise.withResolvers<void>();
  // One made as the tab moved on says nothing of either page, and the recorder asks again.
  const counts = async (jpeg: Parameters<typeof colourOf>[0], current: Promise<boolean>) => {
    if (!(await current)) return;
    given.push(colourOf(jpeg));
    came.resolve();
    came = Promise.withResolvers();
  };
  const watch: NonNullable<RecordedTurn["watch"]> = (at, watching) => {
    const viewer = watchTab(at, {
      ...watching,
      picture: (picture) => {
        watching.picture(picture);
        const now = watching.mark(at);
        void counts(
          picture.jpeg,
          now.then((mark) => mark === picture.mark),
        );
      },
    });
    return {
      ...viewer,
      leave: () => {
        state.left = true;
        leaves.resolve();
        viewer.leave();
      },
    };
  };
  /** Once the recorder was given a picture of `colour`, from now on. */
  const gets = async (colour: string): Promise<void> => {
    if (given.splice(0).includes(colour)) return;
    await came.promise;
    await gets(colour);
  };
  return { watch, gets, state, leaves: leaves.promise };
}

/** A turn of the agent's in the tab, and what its recording kept. */
function turnIn(tab: Tab) {
  const { page, reader, run } = tab;
  const over = new AbortController();
  const kept: string[] = [];
  const failures: string[] = [];
  const state = { on: true };
  const seen = watchedColours();
  const scope = { folder: dirname(run.result), confirmedSites: [run.page], ended: over.signal };
  const plain: TabRun = {
    handsOver: false,
    snapshot: () => reader.snapshot(),
    act: (action) => actTab(reader, scope, action),
    navigate: (target) => navigateTab(page, reader, run.page, target),
  };
  const browser = recorded(plain, {
    page,
    reader,
    watch: seen.watch,
    ended: over.signal,
    isPersons: () => tab.person,
    on: () => state.on,
    keep: async (pictures) => void kept.push(...pictures.map(({ jpeg }) => colourOf(jpeg))),
    failed: (error) => failures.push(String(error)),
  });
  const refs = new Map<string, string>();
  const read = async () => {
    const said = await browser.snapshot();
    for (const [ref, { name }] of elementsOf("read" in said ? said.read.tree : ""))
      refs.set(name, ref);
  };
  return {
    state,
    over,
    gets: seen.gets,
    leaves: seen.leaves,
    read,
    /** The agent's own next step, by the name its last read gave an element. */
    types: (name: string) =>
      browser.act({ kind: "type", ref: refs.get(name) ?? "", text: "Mira Haddad" }),
    presses: (name: string) => browser.act({ kind: "click", ref: refs.get(name) ?? "" }),
    /** What the recording holds once every read and step before is over. */
    kept: async () => {
      await reader.inTurn(async () => undefined);
      await new Promise<void>((done) => setImmediate(done));
      return { kept: [...new Set(kept)], left: seen.state.left, failures };
    },
  };
}

const opens = (tab: Tab, steps: string) =>
  navigateTab(tab.page, tab.reader, `${tab.run.page}?steps=${steps}`, { kind: "job-link" });

/** Opens the page with `steps` and reads it, once the recorder saw it. */
async function begins(tab: Tab, steps: string) {
  const turn = turnIn(tab);
  await opens(tab, steps);
  await turn.gets("blue");
  await turn.read();
  return turn;
}

/** The agent types the name, and looks at the page again. */
async function filled(tab: Tab) {
  const turn = await begins(tab, "name");
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The next step of the same page asks for a password, and the one after for nothing again. */
async function password(tab: Tab) {
  const turn = await begins(tab, "name,password,name");
  await turn.presses("Next");
  await turn.gets("red");
  await turn.read();
  await turn.presses("Next");
  await turn.gets("blue");
  await turn.read();
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The agent goes past a step with the person's date of birth without a read of it. */
async function unread(tab: Tab) {
  const turn = await begins(tab, "name,birth,name");
  await turn.presses("Next");
  await turn.gets("red");
  await turn.presses("Next");
  await turn.gets("blue");
  await turn.read();
  return turn.kept();
}

/** The site shows a step with the date of birth and goes past it by itself, before anything looked. */
async function passedBy(tab: Tab) {
  const turn = await begins(tab, "name,birth,name");
  await inPage(tab.page, "show()");
  await turn.gets("red");
  await inPage(tab.page, "show()");
  await turn.gets("blue");
  await turn.read();
  return turn.kept();
}

/** The site gives the date of birth another name, once a read with recordings off had found it. */
async function renamed(tab: Tab) {
  await opens(tab, "birth");
  await tab.reader.snapshot();
  await inPage(tab.page, 'theirs.querySelector("label").firstChild.data = "Details "; null');
  const turn = turnIn(tab);
  await turn.gets("red");
  await turn.presses("Nothing");
  return turn.kept();
}

/** After a page that asked for a password, another one that asks for nothing. */
async function nextPage(tab: Tab) {
  const turn = await begins(tab, "name,password");
  await turn.presses("Next");
  await turn.gets("red");
  await turn.read();
  await opens(tab, "name");
  await turn.gets("blue");
  await turn.read();
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The person presses in the page while the agent works, and the agent goes on. */
async function pressed(tab: Tab) {
  const turn = await begins(tab, "name");
  await turn.types("Full name");
  await turn.gets("green");
  await pressIn(tab.page);
  await turn.leaves;
  await turn.read();
  const { kept, left, failures } = await turn.kept();
  return { theirs: kept.includes("yellow"), left, failures };
}

/** A turn after one in which the person used the page finds that page still open. */
async function usedBefore(tab: Tab) {
  const before = await begins(tab, "name");
  before.over.abort();
  await pressIn(tab.page);
  const turn = turnIn(tab);
  await turn.gets("yellow");
  await turn.read();
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The agent hands the tab over with a step of its own still unread. */
async function handedOver(tab: Tab) {
  const turn = await begins(tab, "name");
  const typed = turn.types("Full name");
  await turn.gets("green");
  tab.person = true;
  await typed;
  await turn.read();
  return turn.kept();
}

/** The person turns recordings off in the middle of a turn. */
async function turnedOff(tab: Tab) {
  const turn = await begins(tab, "name");
  const typed = turn.types("Full name");
  await turn.gets("green");
  turn.state.on = false;
  await typed;
  await turn.read();
  return turn.kept();
}

/** The turn ends, and what was not looked at yet goes. */
async function ended(tab: Tab) {
  const turn = await begins(tab, "name");
  const typed = turn.types("Full name");
  await turn.gets("green");
  turn.over.abort();
  await typed;
  await turn.read();
  return turn.kept();
}

export const recordedOfTab = (run: Run): Promise<void> =>
  casesOfTab(run, {
    filled,
    password,
    unread,
    passedBy,
    renamed,
    nextPage,
    pressed,
    usedBefore,
    handedOver,
    turnedOff,
    ended,
  });
