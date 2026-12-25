// The recording of an application's tab (T3_FEATURES §7), off until the person turns it on. It takes
// pictures of the tab only while the agent works there, and reads nothing of the page's own accord.
// Each picture waits in memory until a read of the agent's found the same fields in the page and
// none that only the person fills, such as a password or a code. A picture of any other page, or of
// one the person used, is never written.
import { asksPerson } from "@applycalm/browser-engine/asks-person";
import { personsUses } from "@applycalm/browser-engine/box-owner";
import { fieldsFollowed, fieldsKept, inTime } from "@applycalm/browser-engine/fields-shown";
import { type TabPicture, watchTab } from "@applycalm/browser-engine/pictures";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";
import { sentToLink, type TabRun, type TurnRun } from "./job-browser.ts";
import type { JobRunOptions } from "./job-run.ts";
import { keepPictures } from "./recording-files.ts";
import { pageWork, untilOver } from "./under-way.ts";

/** A turn at work in the tab `page`. */
export interface RecordedTurn {
  readonly page: WebContents;
  readonly reader: Pick<PageReader, "inRead" | "foundPersons">;
  /** The engine's pictures of a tab, which the phone's live tab is made of too. A test listens in. */
  readonly watch?: typeof watchTab;
  /** Aborted once the turn has ended. */
  readonly ended: AbortSignal;
  readonly isPersons: () => boolean;
  /** Which time recordings are on, or nothing while they are off. */
  readonly on: () => number | undefined;
  /** Writes pictures that show nothing of the person's alone. */
  readonly keep: (pictures: readonly Shot[]) => Promise<void>;
  readonly failed: (error: unknown) => void;
}

interface Shot {
  /** Just before it was made, so one from before a delete is told from a later one. */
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
  /** Whether it was read, before which Chromium may still show the look of the last page. */
  drawn: boolean;
}
const showing = new WeakMap<WebContents, Shown>();

function shownBy(page: WebContents): Shown {
  const known = showing.get(page);
  if (known !== undefined) return known;
  const uses = personsUses(page);
  // Whatever the person did in a page from before is not known, so nothing of it is kept.
  const shown: Shown = { number: 0, uses, asks: uses > 0, drawn: false };
  page.on("did-navigate", () => {
    const number = shown.number + 1;
    Object.assign(shown, { number, uses: personsUses(page), asks: false, drawn: false });
  });
  showing.set(page, shown);
  return shown;
}

/**
 * The document `page` shows, by its number, and the fields `asked` of it for `who`, or nothing
 * while they change.
 */
async function stateOf(
  page: WebContents,
  asked: typeof fieldsKept,
  who: Parameters<typeof fieldsKept>[1],
): Promise<string | undefined> {
  const shown = shownBy(page);
  const { number } = shown;
  const fields = await asked(page, who);
  return fields === undefined || number !== shown.number ? undefined : `${number} ${fields}`;
}

interface Waiting extends Shot {
  /** What the page was in as it was made, as `stateOf` says. */
  readonly state: string;
  /** Its place among the pictures that came. */
  readonly nth: number;
}

/** The pictures of the last minute that wait for a read of their page, the oldest first. */
function waitingPictures() {
  let waiting: readonly Waiting[] = [];
  // The two before, as a caret that blinks gives the same two in turn.
  let last: readonly Waiting[] = [];
  let came = 0;
  return {
    came: () => came,
    add: ({ state, at, jpeg }: Omit<Waiting, "nth">) => {
      if (last.some((one) => one.state === state && Buffer.from(one.jpeg).equals(jpeg))) return;
      const picture = { state, nth: came++, at, jpeg };
      waiting = [...waiting.slice(1 - MOST_WAITING), picture];
      last = [...last.slice(-1), picture];
    },
    /**
     * Takes out those of `state`, and drops the others of the first `before` that came. Gives the
     * first ones, and whether others went.
     */
    take: (state: string, before: number) => {
      const told: readonly Shot[] = waiting.filter((one) => one.state === state);
      const lost = waiting.filter((one) => one.state !== state && one.nth < before);
      waiting = waiting.filter((one) => one.state !== state && one.nth >= before);
      last = last.filter((one) => !lost.includes(one));
      return { told, lost: lost.length > 0 };
    },
    drop: () => {
      waiting = [];
    },
  };
}

/** What a read of the page found: whether it asks for the person's, and the state it was in. */
interface Found {
  readonly asks: boolean;
  readonly state: string | undefined;
}

/** A read, before which `before` pictures came, that began with the page in the state `from`. */
interface Read {
  readonly found: Promise<Found | undefined>;
  readonly from: string | undefined;
  readonly before: number;
}

/** Whether the tab is still the agent's to record, and whether what it shows may be kept. */
function rightsOf({ page, ended, on, isPersons }: RecordedTurn, shown: Shown) {
  const [uses, since] = [personsUses(page), on()];
  const agents = () =>
    !ended.aborted && on() === since && !isPersons() && personsUses(page) === uses;
  return { agents, mayKeep: () => agents() && !shown.asks && shown.uses === uses };
}

/** How long until the next picture: a page whose words never rest is hurried once at most. */
function pace(): (same: boolean) => number {
  let missed = false;
  return (same) => {
    const wait = same || missed ? EVERY_MS : AGAIN_MS;
    missed = !same;
    return wait;
  };
}

/** When the picture on its way was marked, and whether its page had been read by then. */
interface Marked {
  readonly at: number;
  readonly drawn: boolean;
}

/**
 * Records the tab until the turn ends or the person uses the tab. Gives what each read of the
 * agent's calls before it begins, whose answer takes the tree the read gave.
 */
function records(turn: RecordedTurn): () => Promise<(tree: string) => void> {
  const { page, reader, ended, watch = watchTab } = turn;
  const shown = shownBy(page);
  const { agents, mayKeep } = rightsOf(turn, shown);
  const waitFor = pace();
  const waiting = waitingPictures();
  /** The states a read of this turn found nothing of the person's in. */
  const clean = new Set<string>();
  let next: ReturnType<typeof setTimeout> | undefined;
  let marked: Marked = { at: 0, drawn: false };
  const stop = () => {
    waiting.drop();
    clearTimeout(next);
    ended.removeEventListener("abort", stop);
    viewer.leave();
  };
  /** Keeps the pictures of the page a read saw, once it says that the page asks for nothing. */
  const judge = async ({ found, from, before }: Read) => {
    const { number } = shown;
    const saw = await found;
    if (!agents()) return stop();
    if (number !== shown.number || saw === undefined) return;
    shown.asks ||= saw.asks;
    if (shown.asks) return waiting.drop();
    if (!shown.drawn) viewer.renew();
    shown.drawn = true;
    // A page that changed its fields as it was read is told of by the next read.
    if (from === undefined || saw.state !== from) return;
    clean.add(from);
    const { told, lost } = waiting.take(from, before);
    if (lost) viewer.renew();
    if (told.length > 0 && mayKeep()) await turn.keep(told);
  };
  /** Keeps a picture of a page a read has told of, or has it wait for one. */
  const holds = async ({ mark, jpeg }: TabPicture<string>, at: number) => {
    // An act of the agent's may have found one since.
    if (clean.has(mark)) shown.asks ||= reader.foundPersons();
    if (!mayKeep()) return;
    waiting.add({ state: mark, at, jpeg });
    if (clean.has(mark)) await turn.keep(waiting.take(mark, 0).told);
  };
  /** Takes `picture`, unless the page changed its fields at any time as it was made. */
  const takes = async (picture: TabPicture<string>, { at, drawn }: Marked) => {
    const same = (await stateOf(page, fieldsKept, "picture")) === picture.mark;
    if (!agents()) return stop();
    // A page that draws nothing more gives no other one.
    if (!same) viewer.renew();
    next = setTimeout(() => viewer.seen(picture.number), waitFor(same));
    if (same && drawn) await holds(picture, at);
  };
  // The agent hears nothing of the recording, and no failure of it ends its turn.
  const viewer = watch(page, {
    mark: () => {
      marked = { at: Date.now(), drawn: shown.drawn };
      return stateOf(page, fieldsFollowed, "picture");
    },
    picture: (picture) => void takes(picture, marked).catch(turn.failed),
    ended: stop,
  });
  ended.addEventListener("abort", stop);
  return async () => {
    if (!agents()) return stop;
    // Followed before the read begins, so what the read saw is what the page showed all along.
    const from = await stateOf(page, fieldsFollowed, "read");
    const before = waiting.came();
    return (tree) => void judge({ found: asksIn(turn, tree), from, before }).catch(turn.failed);
  };
}

/** `browser`, the tab's tools of `turn`, with a recording of the tab while recordings are on. */
export function recorded(browser: TabRun, turn: RecordedTurn): TabRun {
  if (turn.on() === undefined) return browser;
  const reads = records(turn);
  return {
    ...browser,
    snapshot: async () => {
      const gave = await reads();
      const read = await browser.snapshot();
      if ("read" in read) gave(read.read.tree);
      return read;
    },
  };
}

/**
 * What the agent's read that gave `tree` says of its page, and the state the page was in all the
 * while. Nothing when the page moves on meanwhile, or when a frame hangs, as the agent's next step
 * waits for this.
 */
async function asksIn({ page, reader }: RecordedTurn, tree: string): Promise<Found | undefined> {
  try {
    return await reader.inRead((tab) => {
      const looks = async () => {
        const asks = reader.foundPersons() || (await asksPerson(tab, tree));
        return { asks, state: await stateOf(page, fieldsKept, "read") };
      };
      return inTime(looks());
    });
  } catch (cause) {
    if (cause instanceof TypeError || cause instanceof RangeError) throw cause;
    return undefined;
  }
}

/**
 * `browser`, the tab's tools of the turn `scope`, with the recording of its application. A job
 * link's turn has no owner of the tab, so the person's Send it is asked for too.
 */
export const recordedTurn = (
  options: Pick<JobRunOptions, "folder" | "recordsTab" | "cleanupFailed">,
  scope: Pick<TurnRun, "application" | "run" | "ended" | "tools" | "unsent">,
  tab: Pick<RecordedTurn, "page" | "reader" | "isPersons" | "watch">,
  browser: TabRun,
): TabRun =>
  recorded(browser, {
    ...tab,
    ended: scope.ended,
    isPersons: () => tab.isPersons() || sentToLink(scope),
    on: () => options.recordsTab?.(),
    // A quit waits for the pictures on their way to the disk.
    keep: (shots) =>
      untilOver(
        pageWork,
        keepPictures(
          options.folder,
          scope.application,
          shots.map(({ at, jpeg }) => ({ run: scope.run, at, jpeg })),
        ),
      ),
    failed: options.cleanupFailed,
  });
