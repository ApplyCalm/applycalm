// The boxes a page opens with alert() and confirm(). One that comes while the person has the tab is
// theirs to answer. The agent's is closed with Cancel and never drawn, and the agent hears that it
// came (ARCHITECTURE §4.3). Electron 45.7.0 draws a box in a listener of its own on the page, and
// closes the box of prompt() with Cancel itself, whoever has the tab. A change to what the agent
// hears is the owner's to read line by line (AGENTS.md, rule 28).
import type { EventEmitter } from "node:events";
import { Option, Schema } from "effect";
import type { WebContents } from "electron";
import { forgetHands, personsUses } from "./box-owner.ts";
import { frameIdOf, framesOf } from "./frames.ts";
import { pressOnOk } from "./presses.ts";

/** Electron's names for a box a page asks for, and for its boxes going as the page leaves. */
const ASKED = "-run-dialog";
const GONE = "-cancel-dialogs";
// Chromium gives -3, ERR_ABORTED, for a load that leaves the document there.
const ABORTED = -3;

type Answer = (accept: boolean, words: string) => void;

const Box = Schema.Struct({
  dialogType: Schema.String,
  messageText: Schema.String,
  frame: Schema.Struct({
    origin: Schema.String,
    osProcessId: Schema.Number,
    frameTreeNodeId: Schema.Number,
  }),
});
const readBox = Schema.decodeUnknownOption(Box);

/** A box of the agent's that no read has told of yet. */
interface Came {
  /** What it said, or nothing once the agent may not hear it. */
  words: string | undefined;
  /** The site and the frame that opened it. */
  readonly origin: string;
  readonly frame: number;
  /** Whether an act has told the agent that it came. */
  told: boolean;
}

/** What the agent has yet to hear of one page's boxes. */
interface Notes {
  came: readonly Came[];
  /** Counts the page's documents, so a read tells the one it read from the next. */
  document: number;
  /** Whether a read of this document found a field only the person fills. */
  asks: boolean;
  /** How many times the person had used the page when its document was last read, or came. */
  uses: number;
}
const untold = new WeakMap<WebContents, Notes>();

/** A box of the person's as their phone shows it (ARCHITECTURE §8). */
export interface PhoneBox {
  /** Its number, which no other box of any page has. */
  readonly id: number;
  readonly kind: "alert" | "confirm";
  readonly words: string;
  /** The site whose frame opened it, or undefined for one that has no address of its own. */
  readonly site: string | undefined;
}

/** A box on the screen that waits for the person, whose page and whose frame's process it holds. */
interface Open {
  readonly page: WebContents;
  readonly process: number;
  /** What the phone shows, or nothing for a box only the computer can answer. */
  readonly phone: PhoneBox | undefined;
  /** The person's answer from the phone, which Chromium takes only if it is the first. */
  readonly answer: (accept: boolean) => void;
  over: boolean;
}
const waiting = new Set<Open>();
let boxes = 0;

/** Who hears of each change of the boxes a page has open, for the person's phone. */
const hearing = new WeakMap<WebContents, Set<() => void>>();
const tellPhone = (page: WebContents) => {
  for (const hear of hearing.get(page) ?? []) hear();
};

/** What waits for boxes to go, in the order it came. */
interface Held {
  readonly holds: () => boolean;
  readonly step: () => void;
}
const held: Held[] = [];

/** The agent hears of this many boxes at most, the last ones, each cut to this many characters. */
const MOST_BOXES = 5;
const MOST_WORDS = 300;
/** The phone shows more, as the person reads there what they would read on the computer. */
const MOST_ON_PHONE = 4000;
const cutTo = (most: number, words: string) =>
  words.length > most ? `${words.slice(0, most)}…` : words;

/** Forgets what the boxes of `notes` that `left` picks said. The agent still hears that they came. */
function silence({ came }: Notes, left: (box: Came) => boolean = () => true): void {
  for (const box of came) if (left(box)) box.words = undefined;
}

/**
 * Notes a box of the agent's for the reads of `page`, with the words of `box` unless a read may not
 * tell them: a field of the page is the person's, or they used the page since it was last read. One
 * in another tab has no words here.
 */
function note(page: WebContents, box?: typeof Box.Type): void {
  const notes = untold.get(page);
  if (notes === undefined) return;
  const hears = !notes.asks && personsUses(page) === notes.uses;
  const said = box?.messageText ?? "";
  const came: Came = {
    words: box !== undefined && hears ? cutTo(MOST_WORDS, said) : undefined,
    origin: box?.frame.origin ?? "",
    frame: box?.frame.frameTreeNodeId ?? -1,
    told: false,
  };
  notes.came = [...notes.came, came].slice(-MOST_BOXES);
}

/** Begins the notes of `page`, which forget what a frame's boxes said once its document leaves. */
function keepNotes(page: WebContents): void {
  const notes: Notes = { came: [], document: 0, asks: false, uses: personsUses(page) };
  untold.set(page, notes);
  const left = (isMainFrame: boolean, processId: number, routingId: number) => {
    const frame = isMainFrame ? undefined : frameIdOf(page, processId, routingId);
    silence(notes, (box) => frame === undefined || box.frame === frame);
    if (!isMainFrame) return;
    notes.document += 1;
    notes.asks = false;
    notes.uses = personsUses(page);
  };
  page.on("did-frame-navigate", (...navigated) => left(navigated[4], navigated[5], navigated[6]));
  page.on("did-fail-load", (...failure) => {
    if (failure[1] !== ABORTED) left(failure[4], failure[5], failure[6]);
  });
}

/** Runs `step` now, or once `holds` no longer says that a box holds it back. */
export function onceFree(holds: () => boolean, step: () => void): void {
  if (holds()) held.push({ holds, step });
  else step();
}

/**
 * Runs `step` now, or once the last box of `page` has gone. A debugger that detaches while a page
 * with a box moves on ends the whole app (Chromium 156, PageHandler::Disable).
 */
export const afterBoxes = (page: WebContents, step: () => void): void =>
  onceFree(() => [...waiting].some((box) => box.page === page), step);

/** Runs `step` now, or once no box is on the screen, as one takes the keyboard of its window. */
export const afterEveryBox = (step: () => void): void => onceFree(() => waiting.size > 0, step);

/** Ends `box`, once, and gives whether it was open. It holds its page a turn more, as it closes. */
function over(box: Open): boolean {
  if (box.over) return false;
  box.over = true;
  tellPhone(box.page);
  setImmediate(() => {
    waiting.delete(box);
    // Each step on its own, so one that throws keeps none after it from running.
    for (const { holds, step } of held.splice(0)) queueMicrotask(() => onceFree(holds, step));
  });
  return true;
}

/** What the phone shows of the box `read`. That of prompt() asks for text, which no box here takes. */
function onPhone(read: typeof Box.Type | undefined): PhoneBox | undefined {
  const kind = read?.dialogType;
  if (read === undefined || (kind !== "alert" && kind !== "confirm")) return undefined;
  boxes += 1;
  const from = URL.parse(read.frame.origin);
  const site = /^https?:$/.test(from?.protocol ?? "") ? from?.host : undefined;
  return { id: boxes, kind, words: cutTo(MOST_ON_PHONE, read.messageText), site };
}

/** Has Electron draw the box `asked` with its own listeners, and waits for the person's answer. */
async function draw(
  page: WebContents,
  draws: readonly Function[],
  asked: unknown,
  answer: Answer,
): Promise<void> {
  const read = Option.getOrUndefined(readBox(asked));
  const process = read?.frame.osProcessId ?? page.getOSProcessId();
  // An alert asks nothing, and Escape closes it as its OK does.
  const counts = read?.dialogType === "confirm" ? pressOnOk(page, Date.now) : undefined;
  // Chromium takes one answer, so none goes to a box that has one or went with its page.
  const answerOnce: Answer = (accept, words) => {
    if (!over(box)) return;
    if (accept) counts?.();
    answer(accept, words);
  };
  const box: Open = {
    page,
    process,
    phone: onPhone(read),
    answer: (accept) => answerOnce(accept, ""),
    over: false,
  };
  waiting.add(box);
  try {
    const drawn = draws.map((each) => Reflect.apply(each, page, [asked, answerOnce]));
    tellPhone(page);
    await Promise.all(drawn);
  } catch (cause) {
    // A box that could not be drawn has nobody to answer it, and its page would wait for ever.
    answerOnce(false, "");
    throw cause;
  }
}

/**
 * Answers each box of `page` from now on, or has it drawn when `isPersons` says it is theirs. The
 * agent hears of its own with the reads of the page `readOf` gives, which is another one for a tab
 * a page opened, and then hears no words.
 */
export function watchBoxes(
  page: WebContents,
  isPersons: () => boolean,
  readOf: () => WebContents | undefined,
): void {
  const events: EventEmitter = page;
  const draws = events.listeners(ASKED);
  // An Electron that draws its boxes another way keeps them, and Playwright answers as before.
  if (draws.length === 0) return;
  keepNotes(page);
  events.removeAllListeners(ASKED);
  events.on(ASKED, (asked: unknown, answer: Answer) => {
    if (isPersons()) {
      void draw(page, draws, asked, answer);
      return;
    }
    const read = readOf();
    if (read === page) note(page, Option.getOrUndefined(readBox(asked)));
    else if (read !== undefined) note(read);
    answer(false, "");
  });
  const gone = () => {
    for (const box of waiting) if (box.page === page) over(box);
  };
  events.on(GONE, gone);
  page.once("destroyed", gone);
}

/** The boxes of `page` that wait for the person now, the newest last. */
const openOn = (page: WebContents) => [...waiting].filter((box) => box.page === page && !box.over);

/** The box over `page` that the person's phone may answer now, the newest if there are more. */
export const phoneBoxOf = (page: WebContents): PhoneBox | undefined =>
  openOn(page).findLast(({ phone }) => phone !== undefined)?.phone;

/** Runs `hear` at each change of the boxes open on `page`, until what this returns runs. */
export function phoneHearsBoxes(page: WebContents, hear: () => void): () => void {
  const hears = hearing.get(page) ?? new Set();
  hearing.set(page, hears.add(hear));
  return () => void hears.delete(hear);
}

/**
 * The person's answer on their phone to the box `id` of `page`, and whether it was the first. An OK
 * counts as a press by the same rule as one at the computer (presses.ts). Electron's own box goes
 * away with it, unless another of the page is open, as Electron takes back all or none.
 */
export function phoneAnswersBox(page: WebContents, id: number, accept: boolean): boolean {
  const box = openOn(page).find(({ phone }) => phone?.id === id);
  if (box === undefined) return false;
  box.answer(accept);
  const events: EventEmitter = page;
  if (openOn(page).length === 0) events.emit(GONE);
  return true;
}

/** The agent's turn begins on `page`, and hears nothing of the boxes before it. */
export function forgetBoxes(page: WebContents): void {
  const notes = untold.get(page);
  if (notes !== undefined) notes.came = [];
  forgetHands(page);
}

/** Whether the boxes of `page` are answered here, so nothing else that hears of one may answer. */
export const answersBoxes = (page: WebContents): boolean => untold.has(page);

/**
 * Whether a box on the screen holds `page`: its own, or one of another tab that a process of its
 * frames opened. A page that closed is held by none.
 */
export function boxWaits(page: WebContents): boolean {
  if (waiting.size === 0 || page.isDestroyed()) return false;
  const frames = framesOf(page).filter((frame) => !frame.isDestroyed());
  const processes = new Set(frames.map((frame) => frame.osProcessId));
  return [...waiting].some((box) => box.page === page || processes.has(box.process));
}

/** Whether a box of `page` came that no act has told the agent of. It is told of each once. */
export function boxCame(page: WebContents): boolean {
  const untoldOf = (untold.get(page)?.came ?? []).filter((box) => !box.told);
  for (const box of untoldOf) box.told = true;
  return untoldOf.length > 0;
}

/** What the boxes of a page said, and how many more came whose words the agent may not hear. */
export interface BoxesTold {
  readonly said: readonly string[];
  readonly unsaid: number;
}

/** What one read of a page tells of the boxes that came before it. */
export interface BoxesRead {
  /** Keeps their words from the agent, and those of every box until another document comes. */
  readonly asksPerson: () => void;
  /**
   * Takes the boxes once the read ended well, when any came. A box tells its words where its frame
   * still shows the document that opened it, and at a site of the page's frames, each of which the
   * read found on the public web (§4.4).
   */
  readonly take: () => BoxesTold | undefined;
}

/** Begins a read of `page`. A box that comes from now on waits for the next, which sees its page. */
export function readsBoxes(page: WebContents): BoxesRead | undefined {
  const notes = untold.get(page);
  if (notes === undefined) return undefined;
  const { came, document } = notes;
  const uses = personsUses(page);
  return {
    asksPerson: () => {
      if (notes.document !== document) return;
      notes.asks = true;
      silence(notes);
    },
    take: () => {
      if (notes.document === document) notes.uses = uses;
      if (came.length === 0) return undefined;
      notes.came = notes.came.filter((box) => !came.includes(box));
      const frames = framesOf(page);
      const shown = new Set(frames.map((frame) => frame.frameTreeNodeId));
      const sites = new Set(frames.map((frame) => URL.parse(frame.url)?.origin));
      const said = came.flatMap(({ words, origin, frame }) => {
        const web = /^https?:\/\//.test(origin) && sites.has(origin);
        return words !== undefined && web && shown.has(frame) ? [words] : [];
      });
      return { said, unsaid: came.length - said.length };
    },
  };
}
