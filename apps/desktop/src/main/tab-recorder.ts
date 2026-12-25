// The recording of an application's tab (T3_FEATURES §7), off until the person turns it on. It takes
// pictures of the tab only while the agent works there. Each waits in memory until a look at the
// page, before the agent's next step, finds nothing only the person fills, such as a password or a
// code. A picture of any other page, or of one the person used, is never written.
import { asksPerson } from "@applycalm/browser-engine/asks-person";
import { personsUses } from "@applycalm/browser-engine/box-owner";
import { watchTab } from "@applycalm/browser-engine/pictures";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { keepRecorded } from "@applycalm/core/recordings";
import type { WebContents } from "electron";
import { fileWriters } from "./file-writers.ts";
import type { TabRun } from "./job-browser.ts";

/** A turn at work in the tab `page`. */
export interface RecordedTurn {
  readonly page: WebContents;
  readonly reader: Pick<PageReader, "inRead" | "aside">;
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

interface Waiting extends Shot {
  readonly document: number;
  /** Its place among the pictures that came. */
  readonly nth: number;
}

/** Says of each picture whether it differs from the two before, as a caret that blinks does not. */
function differing() {
  let last: readonly Uint8Array[] = [];
  return (jpeg: Uint8Array) => {
    const same = last.some((one) => Buffer.from(one).equals(jpeg));
    if (!same) last = [...last.slice(-1), jpeg];
    return !same;
  };
}

/** The pictures of the last minute that wait for a look at their page, the oldest first. */
function waitingPictures() {
  let waiting: Waiting[] = [];
  let came = 0;
  const differs = differing();
  return {
    came: () => came,
    any: () => waiting.length > 0,
    add: (document: number, jpeg: Uint8Array) => {
      if (!differs(jpeg)) return;
      const picture = { document, nth: came++, at: Date.now(), jpeg };
      waiting = [...waiting.slice(1 - MOST_WAITING), picture];
    },
    /** Takes out the first `before` that came, and gives those of `document`. */
    take: (document: number, before: number): readonly Shot[] => {
      const taken = waiting.filter((one) => one.nth < before && one.document === document);
      waiting = waiting.filter((one) => one.nth >= before);
      return taken;
    },
    drop: () => {
      waiting = [];
    },
  };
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
  const { page, reader, ended } = turn;
  const shown = shownBy(page);
  const uses = personsUses(page);
  const waiting = waitingPictures();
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
  /** Keeps the first `before` pictures once `asks` says that their page asks for nothing. */
  const judge = async (asks: Promise<boolean | undefined>, before: number) => {
    const { number } = shown;
    const said = await asks;
    if (!agents()) return stop();
    if (number !== shown.number) return;
    shown.asks ||= said === true;
    const told = waiting.take(number, before);
    // Without a read nothing is known of what these pictures show.
    if (said === undefined) return;
    if (!shown.drawn) {
      shown.drawn = true;
      viewer.renew();
    }
    if (told.length > 0 && mayKeep()) await turn.keep(told);
  };
  // The agent hears nothing of the recording, and no failure of it ends its turn.
  const judged = async (asks: Promise<boolean | undefined>, before: number) => {
    looks += 1;
    await judge(asks, before).catch(turn.failed);
    looks -= 1;
  };
  const look = () => {
    if (waiting.any()) void judged(looksNow(reader, ended), waiting.came());
  };
  const { watch = watchTab } = turn;
  const viewer = watch<number>(page, {
    mark: async () => shown.number,
    picture: ({ number, mark, jpeg }) => {
      if (!agents()) return stop();
      if (mark !== shown.number) {
        // The tab moved on while it was made. A page that draws nothing more gives no other one.
        viewer.renew();
        return viewer.seen(number);
      }
      if (shown.drawn && mayKeep()) waiting.add(mark, jpeg);
      next = setTimeout(() => {
        // No step of the agent's came, as at the end of a turn, so nothing else looks.
        if (looks === 0) look();
        viewer.seen(number);
      }, EVERY_MS);
    },
    ended: stop,
  });
  ended.addEventListener("abort", stop);
  const reads = (before: number) => (tree: string) => void judged(asksIn(reader, tree), before);
  return { look, reads: () => reads(waiting.came()) };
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
async function unlessMoved(look: () => Promise<boolean | undefined>): Promise<boolean | undefined> {
  try {
    return await look();
  } catch (cause) {
    if (cause instanceof TypeError || cause instanceof RangeError) throw cause;
    return undefined;
  }
}

/** Whether the page of the read that gave `tree` asks for anything only the person fills. */
const asksIn = (reader: RecordedTurn["reader"], tree: string) =>
  unlessMoved(() =>
    reader.inRead(
      async (tab, _seen, _page, found) => found.theirs.size > 0 || (await asksPerson(tab, tree)),
    ),
  );

/** Whether the page does so as it is now, in a read the agent hears nothing of. */
const looksNow = (reader: RecordedTurn["reader"], ended: AbortSignal) =>
  unlessMoved(async () => {
    const asks = await reader.aside((tab, { tree }) => asksPerson(tab, tree), ended);
    return "refused" in asks ? undefined : asks.value;
  });

/** Keeps the pictures of run `run` in the files of `application`, unless it was deleted. */
export const keptIn =
  (folder: string, application: number, run: number): RecordedTurn["keep"] =>
  async (shots) => {
    const pictures = shots.map(({ at, jpeg }) => ({ run, at, jpeg }));
    await fileWriters.write(application, () => keepRecorded(folder, application, pictures));
  };
