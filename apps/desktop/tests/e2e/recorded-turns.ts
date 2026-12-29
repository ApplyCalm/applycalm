// The turns of an agent that tab-recorded.ts records in recorded.html, whose colour says what it
// shows, with the app's own recorder on their tab.
import { dirname } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { watchTab } from "@applycalm/browser-engine/pictures";
import { nativeImage } from "electron";
import type { Locator, Page } from "playwright-core";
import type { TabRun } from "../../src/main/job-browser.ts";
import { recorded, type RecordedTurn } from "../../src/main/tab-recorder.ts";
import type { Tab } from "./tab-box-steps.ts";
import { inPage } from "./tab-press.ts";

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
export function colourOf(jpeg: Uint8Array): string {
  const pixels = nativeImage.createFromBuffer(Buffer.from(jpeg)).toBitmap();
  const at = pixels.length - 4 * 20;
  const off = (colour: readonly number[]) =>
    colour.reduce((sum, part, nth) => sum + Math.abs((pixels[at + nth] ?? 0) - part), 0);
  const [nearest] = Object.entries(COLOURS).toSorted(([, one], [, other]) => off(one) - off(other));
  return nearest?.[0] ?? "none";
}

export type Watch = NonNullable<RecordedTurn["watch"]>;

/** The engine's pictures, and the colours the recorder was given of them until it left. */
export function watchedColours(pictures: Watch = watchTab) {
  const given: string[] = [];
  const state = { left: false };
  const leaves = Promise.withResolvers<void>();
  let came = Promise.withResolvers<void>();
  // One made as the tab moved on says nothing of either page, and a page at rest gives no other.
  const counts = async (
    jpeg: Parameters<typeof colourOf>[0],
    current: Promise<boolean>,
    again: () => void,
  ) => {
    if (!(await current)) return again();
    given.push(colourOf(jpeg));
    came.resolve();
    came = Promise.withResolvers();
  };
  const watch: Watch = (at, watching) => {
    const viewer = pictures(at, {
      ...watching,
      picture: (picture) => {
        watching.picture(picture);
        const now = watching.mark(at);
        void counts(
          picture.jpeg,
          now.then((mark) => mark === picture.mark),
          () => viewer.renew(),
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

/** What a case has of its own in place of the engine's pictures and the tab's reader. */
interface Own {
  readonly pictures?: Watch;
  readonly reader?: RecordedTurn["reader"];
  readonly snapshot?: TabRun["snapshot"];
}

/** Ends once every read and step before is over, and what the recorder does with it. */
export async function settles({ page, reader }: Tab): Promise<void> {
  await reader.inTurn(async () => undefined);
  // The recorder asks the page about its last picture, and the page answers in turn.
  await inPage(page, "null");
  await new Promise<void>((done) => setImmediate(done));
}

/** A turn of the agent's in the tab, of which nothing is recorded. */
export function plainTurn(
  { page, reader, run }: Tab,
  ended: AbortSignal,
  snapshot: TabRun["snapshot"] = () => reader.snapshot(),
): TabRun {
  const scope = { folder: dirname(run.result), confirmedSites: [run.page], ended };
  return {
    handsOver: false,
    snapshot,
    act: (action) => actTab(reader, scope, action),
    navigate: (target) => navigateTab(page, reader, run.page, target),
  };
}

/** A turn of the agent's in the tab, and what its recording kept. */
export function turnIn(tab: Tab, own: Own = {}) {
  const { page, reader } = tab;
  const over = new AbortController();
  const kept: string[] = [];
  const failures: string[] = [];
  const state: { on: number | undefined } = { on: 0 };
  const seen = watchedColours(own.pictures);
  const plain = plainTurn(tab, over.signal, own.snapshot);
  const browser = recorded(plain, {
    page,
    reader: own.reader ?? reader,
    watch: seen.watch,
    ended: over.signal,
    isPersons: () => tab.person,
    on: () => state.on,
    keep: async (pictures) => {
      kept.push(...pictures.map(({ jpeg }) => colourOf(jpeg)));
    },
    failed: (error) => failures.push(String(error)),
  });
  const refs = new Map<string, string>();
  const read = async () => {
    const said = await browser.snapshot();
    for (const [ref, { name }] of elementsOf("read" in said ? said.read.tree : ""))
      refs.set(name, ref);
  };
  /** Reads until a picture of `colour` is kept, as a read of a slow page tells of none. */
  const readUntil = async (colour: string): Promise<void> => {
    await read();
    await settles(tab);
    if (!kept.includes(colour)) await readUntil(colour);
  };
  return {
    state,
    over,
    readUntil,
    gets: seen.gets,
    leaves: seen.leaves,
    read,
    /** The agent's own next step, by the name its last read gave an element. */
    types: (name: string) =>
      browser.act({ kind: "type", ref: refs.get(name) ?? "", text: "Mira Haddad" }),
    presses: (name: string) => browser.act({ kind: "click", ref: refs.get(name) ?? "" }),
    /** What the recording holds once every read and step before is over. */
    kept: async () => {
      await settles(tab);
      return { kept: [...new Set(kept)], left: seen.state.left, failures };
    },
  };
}

/** The page of a read, whose top frame answers what the recorder asks of its fields by `answers`. */
export const inFrames =
  (answers: (fields: Locator, read: Parameters<Locator["evaluateAll"]>[0]) => Promise<unknown>) =>
  (page: Page): Page =>
    new Proxy(page, {
      get: (target, key): unknown =>
        key === "frames"
          ? () => [
              {
                locator: (fields: string) => ({
                  evaluateAll: (read: Parameters<Locator["evaluateAll"]>[0]) =>
                    answers(target.locator(fields), read),
                }),
              },
            ]
          : Reflect.get(target, key, target),
    });

export const readerWith = (
  reader: Tab["reader"],
  over: (page: Page) => Page,
): RecordedTurn["reader"] => ({
  ...reader,
  inRead: (use) => reader.inRead((page, ...read) => use(over(page), ...read)),
});

export const opens = (tab: Tab, steps: string) =>
  navigateTab(tab.page, tab.reader, `${tab.run.page}?steps=${steps}`, { kind: "job-link" });

/** Opens the page with `steps` and reads it, and goes on once its first step was kept. */
export async function begins(tab: Tab, steps: string, own: Own = {}) {
  const turn = turnIn(tab, own);
  await opens(tab, steps);
  await turn.gets("blue");
  await turn.readUntil("blue");
  return turn;
}
