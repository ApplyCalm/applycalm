// The recording of an application's tab (T3_FEATURES §7), off until the person turns it on. It takes
// pictures of the tab only while the agent works there. Each waits in memory until a look at the
// page, before the agent's next step, finds the same fields in it and none that only the person
// fills, such as a password or a code. A picture of any other page, or of one the person used, is
// never written.
import { asksPerson } from "@applycalm/browser-engine/asks-person";
import { personsUses } from "@applycalm/browser-engine/box-owner";
import { fieldsShown } from "@applycalm/browser-engine/fields-shown";
import { type TabPicture, watchTab } from "@applycalm/browser-engine/pictures";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { keepRecorded } from "@applycalm/core/recordings";
import type { WebContents } from "electron";
import { fileWriters } from "./file-writers.ts";
import type { TabRun, TurnRun } from "./job-browser.ts";
import type { JobRunOptions } from "./job-run.ts";

/** A turn at work in the tab `page`. */
export interface RecordedTurn {
  readonly page: WebContents;
  readonly reader: Pick<PageReader, "inRead" | "aside" | "foundPersons">;
  /** The engine's pictures of a tab, which the phone's live tab is made of too. A test listens in. */
  readonly watch?: typeof watchTab;
  /** Aborted once the turn has ended. */
  readonly ended: AbortSignal;
  readonly isPersons: () => boolean;
  readonly on: () => boolean;
  /** Writes pictures that show nothing of the person's alone. */
  readonly keep: (pictures: readonly Shot[]) => Promise<void>;
  readonly failed: (error: unknown) => void;
}

interface Shot {
  readonly at: number;
  readonly jpeg: Uint8Array;
}

/** At most one picture a second, and the last minute of them until a read tells of the page. */
const EVERY_MS = 1000;
const MOST_WAITING = 60;
/** How soon another picture is made in place of one of a page that changed its fields meanwhile. */
const AGAIN_MS = 100;

/** The document a tab shows. */
interface Shown {
  number: number;
  /** How many times the person had used the tab when it came. */
  uses: number;
  /** Whether it asks for what only the person fills, or may show what they put in it. */
  asks: boolean;
  /** Whether a picture may show this one: Chromium can hold the last page's look for a moment. */
  drawn: boolean;
}
const showing = new WeakMap<WebContents, Shown>();

function shownBy(page: WebContents): Shown {
  const known = showing.get(page);
  if (known !== undefined) return known;
  const uses = personsUses(page);
  // Whatever the person did in a page from before is not known, so nothing of it is kept.
  const shown: Shown = { number: 0, uses, asks: uses > 0, drawn: uses === 0 };
  page.on("did-navigate", () => {
    const now = personsUses(page);
    const drawn = shown.drawn && !shown.asks && shown.uses === now;
    Object.assign(shown, { number: shown.number + 1, uses: now, asks: false, drawn });
  });
  showing.set(page, shown);
  return shown;
}

/** The document `page` shows, by its number, and the fields in it, or nothing while they change. */
async function stateOf(page: WebContents, shown: Shown): Promise<string | undefined> {
  const { number } = shown;
  const fields = await fieldsShown(page);
  return fields === undefined || number !== shown.number ? undefined : `${number} ${fields}`;
}

interface Waiting extends Shot {
  /** What the page was in as it was made, as `stateOf` says. */
  readonly state: string;
  /** Its place among the pictures that came. */
  readonly nth: number;
}

/** The pictures of the last minute that wait for a look at their page, the oldest first. */
function waitingPictures() {
  let waiting: readonly Waiting[] = [];
  // The two before, as a caret that blinks gives the same two in turn.
  let last: readonly Waiting[] = [];
  let came = 0;
  return {
    came: () => came,
    any: () => waiting.length > 0,
    add: (state: string, jpeg: Uint8Array) => {
      if (last.some((one) => one.state === state && Buffer.from(one.jpeg).equals(jpeg))) return;
      const picture = { state, nth: came++, at: Date.now(), jpeg };
      waiting = [...waiting.slice(1 - MOST_WAITING), picture];
      last = [...last.slice(-1), picture];
    },
    /** Takes out the first `before` that came. Gives those of `state`, and whether others went. */
    take: (state: string | undefined, before: number) => {
      const taken = waiting.filter((one) => one.nth < before);
      waiting = waiting.filter((one) => one.nth >= before);
      const told: readonly Shot[] = taken.filter((one) => one.state === state);
      const lost = taken.filter((one) => one.state !== state);
      last = last.filter((one) => !lost.includes(one));
      return { told, lost: lost.length > 0 };
    },
    drop: () => {
      waiting = [];
    },
  };
}

/** What a look at the page found: whether it asks for the person's, and the state it was in. */
interface Found {
  readonly asks: boolean;
  readonly state: string | undefined;
}

/** A look, for the first `before` pictures, that began with the page in the state `from`. */
interface Look {
  readonly found: Promise<Found | undefined>;
  readonly from: Promise<string | undefined>;
  readonly before: number;
}

/** What a recording does as the agent works. */
interface Recording {
  /** The agent begins a read. What it gives back takes the tree the read gave. */
  readonly reads: () => (tree: string) => void;
  /** Looks at the page for what waits, in the tab's turn before the step that comes. */
  readonly look: () => void;
}

/** Records the tab until the turn ends or the person uses the tab. */
function records(turn: RecordedTurn): Recording {
  const { page, reader, ended, watch = watchTab } = turn;
  const shown = shownBy(page);
  const uses = personsUses(page);
  const waiting = waitingPictures();
  const stateNow = () => stateOf(page, shown);
  let next: ReturnType<typeof setTimeout> | undefined;
  let looks = 0;
  const agents = () =>
    !ended.aborted && turn.on() && !turn.isPersons() && personsUses(page) === uses;
  const mayKeep = () => agents() && !shown.asks && shown.uses === uses;
  const stop = () => {
    waiting.drop();
    clearTimeout(next);
    ended.removeEventListener("abort", stop);
    viewer.leave();
  };
  /** Keeps the pictures of the page a look saw, once it says that the page asks for nothing. */
  const judge = async ({ found, from, before }: Look) => {
    const { number } = shown;
    const [saw, began] = await Promise.all([found, from]);
    if (!agents()) return stop();
    if (number !== shown.number) return;
    shown.asks ||= saw?.asks === true;
    // A page that changed its fields as it was looked at tells of none of the pictures.
    const { told, lost } = waiting.take(saw?.state === began ? began : undefined, before);
    // Without a read nothing is known of what these pictures show.
    if (saw === undefined) return;
    if (!shown.drawn || lost) viewer.renew();
    shown.drawn = true;
    if (told.length > 0 && mayKeep()) await turn.keep(told);
  };
  // The agent hears nothing of the recording, and no failure of it ends its turn.
  const judged = async (look: Look) => {
    looks += 1;
    await judge(look).catch(turn.failed);
    looks -= 1;
  };
  const look = () => {
    if (!waiting.any()) return;
    const [from, before] = [stateNow(), waiting.came()];
    void judged({ found: looksNow(reader, stateNow, ended), from, before });
  };
  /** Has `picture` wait for a look, unless the page changed its fields as it was made. */
  const takes = async ({ number, mark, jpeg }: TabPicture<string>) => {
    const same = (await stateNow()) === mark;
    if (!agents()) return stop();
    // A page that draws nothing more gives no other one.
    if (!same) viewer.renew();
    else if (shown.drawn && mayKeep()) waiting.add(mark, jpeg);
    next = setTimeout(
      () => {
        // No step of the agent's came, as at the end of a turn, so nothing else looks.
        if (looks === 0) look();
        viewer.seen(number);
      },
      same ? EVERY_MS : AGAIN_MS,
    );
  };
  const viewer = watch(page, { mark: stateNow, picture: (made) => void takes(made), ended: stop });
  ended.addEventListener("abort", stop);
  const reads = () => {
    const [from, before] = [stateNow(), waiting.came()];
    return (tree: string) => void judged({ found: asksIn(reader, stateNow, tree), from, before });
  };
  return { look, reads };
}

/** `browser`, the tab's tools of `turn`, with a recording of the tab while recordings are on. */
export function recorded(browser: TabRun, turn: RecordedTurn): TabRun {
  if (!turn.on()) return browser;
  const recording = records(turn);
  return {
    ...browser,
    snapshot: async () => {
      const gave = recording.reads();
      const read = await browser.snapshot();
      if ("read" in read) gave(read.read.tree);
      return read;
    },
    act: (action, before) => {
      recording.look();
      return browser.act(action, before);
    },
    navigate: (target) => {
      recording.look();
      return browser.navigate(target);
    },
  };
}

/** What `look` finds, or nothing when the page moves on as it is looked at. */
async function unlessMoved(look: () => Promise<Found | undefined>): Promise<Found | undefined> {
  try {
    return await look();
  } catch (cause) {
    if (cause instanceof TypeError || cause instanceof RangeError) throw cause;
    return undefined;
  }
}

/** The state of the tab, told in its own turn, so no step of the agent's comes in between. */
type StateNow = () => Promise<string | undefined>;

/** What the page of the read that gave `tree` asks for, and its state right after. */
const saysOf = async (
  reader: RecordedTurn["reader"],
  stateNow: StateNow,
  tab: Parameters<typeof asksPerson>[0],
  tree: string,
) => {
  const asks = (await asksPerson(tab, tree)) || reader.foundPersons();
  return { asks, state: await stateNow() };
};

/** What the agent's read that gave `tree` says of its page. */
const asksIn = (reader: RecordedTurn["reader"], stateNow: StateNow, tree: string) =>
  unlessMoved(() => reader.inRead((tab) => saysOf(reader, stateNow, tab, tree)));

/** What the page says as it is now, in a read the agent hears nothing of. */
const looksNow = (reader: RecordedTurn["reader"], stateNow: StateNow, ended: AbortSignal) =>
  unlessMoved(async () => {
    const read = await reader.aside((tab, { tree }) => saysOf(reader, stateNow, tab, tree), ended);
    return "refused" in read ? undefined : read.value;
  });

/** Keeps the pictures of run `run` in the files of `application`, unless it was deleted. */
const keptIn =
  (folder: string, application: number, run: number): RecordedTurn["keep"] =>
  async (shots) => {
    const pictures = shots.map(({ at, jpeg }) => ({ run, at, jpeg }));
    await fileWriters.write(application, () => keepRecorded(folder, application, pictures));
  };

/** `browser`, the tab's tools of the turn `scope`, with the recording of its application. */
export const recordedTurn = (
  { folder, recordsTab, cleanupFailed }: JobRunOptions,
  { application, run, ended }: Pick<TurnRun, "application" | "run" | "ended">,
  tab: Pick<RecordedTurn, "page" | "reader" | "isPersons">,
  browser: TabRun,
): TabRun =>
  recorded(browser, {
    ...tab,
    ended,
    on: () => recordsTab?.() === true,
    keep: keptIn(folder, application, run),
    failed: cleanupFailed,
  });
