// What a tab showed as the person pressed in it, or as the guard held a form of it, which the
// watch of sent forms (send-watch.ts) compares with what the tab shows once the site answered.
import { Option } from "effect";
import type { WebContents, WebFrameMain } from "electron";
import { framesOf } from "./frames.ts";
import { type PageSaid, pressSends } from "./outcome.ts";
import { landedOn, type Press, readSaid, type Said } from "./press-said.ts";
import { finderOnPage, type PressedBy, saidOnPage, SELECTORS } from "./said-page.ts";
import { kitOnPage } from "./written.ts";

/** The page as it was when the person pressed. */
export interface Look {
  readonly page: WebContents;
  readonly main: number | undefined;
  readonly addresses: ReadonlyMap<number, string>;
  readonly said: Promise<Said>;
  /** The press, which the frame it landed in tells of. A form the guard held has none. */
  readonly press: Press | undefined;
}

// A page that stands still, or one that goes, gives no answer.
const READ_LIMIT_MS = 2000;

const looks = new WeakMap<WebContents, Look>();
// The look of each held form, by its request, which nothing the person does in the tab before Send
// it changes.
const heldLooks = new Map<number, Look>();

export const wait = (ms: number) =>
  new Promise<undefined>((done) => setTimeout(done, ms, undefined));

const nothing = () => undefined;

/** What `frame` shows, or nothing when it cannot be read, as one that is leaving. */
async function saidIn(frame: WebFrameMain, by: PressedBy): Promise<PageSaid | undefined> {
  const finder = `(${String(finderOnPage)})((${String(kitOnPage)})())`;
  const script = `(${String(saidOnPage)})(${finder}, "${by}", ${JSON.stringify(SELECTORS)})`;
  const read = frame.executeJavaScript(script).then((said: unknown) => said, nothing);
  return Option.getOrUndefined(readSaid(await Promise.race([read, wait(READ_LIMIT_MS)])));
}

/** What each of `frames` shows. */
export async function saidBy(frames: readonly WebFrameMain[], by: PressedBy): Promise<Said> {
  const each = frames.map(async (frame) => {
    const id = frame.frameTreeNodeId;
    const said = await saidIn(frame, by);
    return said === undefined ? [] : [[id, said] as const];
  });
  return new Map((await Promise.all(each)).flat());
}

function lookNow(page: WebContents, by: PressedBy, press?: Press): Look {
  const frames = framesOf(page);
  return {
    page,
    main: frames[0]?.frameTreeNodeId,
    addresses: new Map(frames.map((frame) => [frame.frameTreeNodeId, frame.url])),
    said: saidBy(frames, by),
    press,
  };
}

/**
 * What the page of `look` showed, once a request came of its press. The frame the press landed in
 * told it then, out of reach of the page's scripts, so that goes before what the app read of the
 * frame, and no other frame can name a button the person pressed. When it may have told of another
 * press, no button is known.
 */
export async function saidAt({ said, press, addresses }: Look): Promise<Said> {
  const read = await said;
  const landed = press === undefined ? "untold" : landedOn(press, addresses);
  if (landed === "untold") return read;
  const others = [...read].map(([id, one]) => [id, { ...one, pressed: "" }] as const);
  return new Map(landed === "doubt" ? others : [...others, [landed.frame, landed.said]]);
}

/**
 * Whether the press of `look` may have been on a button that sends, though which is in doubt. Its
 * frame may tell nothing, so what the app itself read of the page is asked too.
 */
export async function mayHaveSent({
  said,
  press,
  addresses,
}: Pick<Look, "said" | "press" | "addresses">): Promise<boolean> {
  if (press === undefined || landedOn(press, addresses) !== "doubt") return false;
  return (
    press.told.some((one) => pressSends(one.said)) || [...(await said).values()].some(pressSends)
  );
}

/** Notes what `page` shows now, as the person presses in it, and what their press lands on. */
export const lookBefore = (page: WebContents, by: PressedBy, press?: Press): void =>
  void looks.set(page, lookNow(page, by, press));

/** The look of `page` as the person last pressed there. */
export const lastLook = (page: WebContents): Look | undefined => looks.get(page);

/** What `page` sends from now comes of no press, as what it saves while the person types. */
export const forgetLook = (page: WebContents): void => void looks.delete(page);

/** Gives `page`, which `opener` opened, what the opener showed as the person pressed there. */
export function carryLook(opener: WebContents, page: WebContents): void {
  const look = looks.get(opener);
  if (look !== undefined) looks.set(page, look);
}

/** Gives `page`, which `opener` opened for a form the guard refused, what the opener shows now. */
export const lookAtOpener = (opener: WebContents, page: WebContents): void =>
  void looks.set(page, lookNow(opener, "held"));

/**
 * Keeps what `page` shows as the guard holds its request `request`. A tab opened only to send the
 * form shows no page, so its look is of the page that opened it.
 */
export function lookHeld(page: WebContents, request: number): void {
  const look = page.getURL() === "" ? looks.get(page) : lookNow(page, "held");
  if (look !== undefined) heldLooks.set(request, look);
}

/**
 * The person let the held `request` of `page` go, so what the page sends next has its look too, as
 * of a press of its own.
 */
export function lookLetGo(page: WebContents, request: number): void {
  const look = heldLooks.get(request);
  if (look !== undefined) looks.set(page, { ...look });
}

export const heldLookOver = (request: number): void => void heldLooks.delete(request);
