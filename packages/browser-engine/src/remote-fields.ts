// The fields of a page that no picture tells the person's phone enough of (ARCHITECTURE §8): the
// drop-down lists, which Chromium would open on the computer alone, and whether a field takes text.
// As in T3 Code's preview, a list stays shut on the computer, and its options go to the phone. A
// choice counts as no press, so a form that sends itself on one is held for Send it (§4.4). Nothing
// the harness can call reaches this file. Tested in apps/desktop/tests/e2e/phone-lists.e2e.ts.
import { Schema } from "effect";
import type { WebContents } from "electron";
import { agentDrivesTab, textEndsPresses, turnsOf } from "./presses.ts";
import {
  documentIn,
  drawn,
  fieldIn,
  focusedFrame,
  followedOf,
  type Frame,
  frameAt,
  inFrame,
  mainFrameOf,
  NotReady,
  type Point,
  send,
} from "./remote-frames.ts";
import type { RemoteAnswer } from "./remote-press.ts";
import { tabOwners } from "./tab-owners.ts";

// A list longer than this is no question of a form, and a label longer than this no answer.
const MOST_OPTIONS = 5000;
const LONGEST_LABEL = 300;
// The page's own person at the computer gets their lists back after this, whatever comes between.
const SHUT_MS = 5000;

// A list the page draws itself, or one that shows several options at once, is on the picture.
const OPENS = `(select) => !select.multiple && select.size <= 1 && !select.matches(":disabled") &&
  getComputedStyle(select).appearance !== "base-select"`;
const LABEL = `(option) => option.label.trim().slice(0, ${LONGEST_LABEL})`;
const SHOWN = `(node) => !node.hidden && getComputedStyle(node).display !== "none"`;

/** Keeps the list under the next press shut, and notes which it was. */
const SHUTS = `(limit) => {
  globalThis.phoneList?.ends();
  const opens = ${OPENS};
  const hears = (event) => {
    const select = event.composedPath().find(({ tagName }) => tagName === "SELECT");
    if (!event.isTrusted || select === undefined || !opens(select)) return;
    event.preventDefault();
    list.select = select;
  };
  const ends = () => {
    clearTimeout(timer);
    removeEventListener("mousedown", hears, true);
  };
  const timer = setTimeout(ends, limit);
  const list = { ends };
  addEventListener("mousedown", hears, true);
  globalThis.phoneList = list;
  return true;
}`;

/** Notes the list that has the focus, if one does. */
const FOCUSED = `() => {
  globalThis.phoneList?.ends();
  let one = document.activeElement;
  while (one?.shadowRoot?.activeElement) one = one.shadowRoot.activeElement;
  const opens = ${OPENS};
  const select = one?.tagName === "SELECT" && opens(one) ? one : undefined;
  globalThis.phoneList = { select, ends: () => undefined };
  return true;
}`;

/** Reads the options of the list noted, and gives it the focus, as a press on it would. */
const READS = `(number) => {
  const list = globalThis.phoneList;
  list?.ends();
  const select = list?.select;
  if (!select?.isConnected) return null;
  select.focus({ preventScroll: true });
  const label = ${LABEL};
  const shown = ${SHOWN};
  const groupOf = ({ parentElement }) => parentElement?.tagName === "OPTGROUP" ? parentElement : undefined;
  const options = [...select.options]
    .filter((option) => shown(option) && (groupOf(option) === undefined || shown(groupOf(option))))
    .slice(0, ${MOST_OPTIONS});
  Object.assign(list, { number, options, labels: options.map(label) });
  const chosen = options.indexOf(select.selectedOptions[0]);
  return {
    chosen: chosen < 0 ? null : chosen,
    options: options.map((option) => ({
      label: label(option),
      disabled: option.matches(":disabled"),
      ...(groupOf(option) === undefined ? {} : { group: label(groupOf(option)) }),
    })),
  };
}`;

/** Chooses as a person does, unless the list is no longer what the phone shows. */
const CHOOSES = `(number, at) => {
  const { number: noted, select, options = [], labels = [] } = globalThis.phoneList ?? {};
  const option = options[at];
  const opens = ${OPENS};
  const label = ${LABEL};
  if (noted !== number || !select.isConnected || !opens(select)) return false;
  if (option?.closest("select") !== select || option.matches(":disabled")) return false;
  if (label(option) !== labels[at]) return false;
  if (option.selected) return true;
  option.selected = true;
  select.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}`;

const readList = Schema.decodeUnknownSync(
  Schema.NullOr(
    Schema.Struct({
      chosen: Schema.NullOr(Schema.Int),
      options: Schema.Array(
        Schema.Struct({
          label: Schema.String,
          disabled: Schema.Boolean,
          /** The heading it stands under. */
          group: Schema.optionalKey(Schema.String),
        }),
      ),
    }),
  ),
);

/** A drop-down list of a page that the person opened from the phone. */
export interface OpenList extends NonNullable<ReturnType<typeof readList>> {
  /** Its number, which no other list of any page has. */
  readonly id: number;
  readonly frame: Frame;
  /** The application the tab was open for, and how often it had changed hands. */
  readonly application: number | undefined;
  readonly turns: number;
}

let lists = 0;

/** Why no choice may go into `page` from a list opened as `held` says, or nothing when one may. */
function refusal(
  page: WebContents,
  held: Pick<OpenList, "application" | "turns">,
): "gone" | "agents-tab" | undefined {
  if (page.isDestroyed() || tabOwners.ownerOf(page.id) !== held.application) return "gone";
  if (agentDrivesTab(page)) return "agents-tab";
  return turnsOf(page) === held.turns ? undefined : "gone";
}

/** The options of the list noted in `frame`, or nothing when none is there or the page went on. */
async function listIn(page: WebContents, frame: Frame): Promise<OpenList | undefined> {
  lists += 1;
  const id = lists;
  const held = { id, frame, application: tabOwners.ownerOf(page.id), turns: turnsOf(page) };
  // The read gives the list the focus, which it must not take from the agent's field.
  const before = () => {
    if (refusal(page, held) !== undefined) throw new NotReady("the tab changed hands");
  };
  try {
    const call = { script: READS, args: [id], gives: "value", before } as const;
    const { value } = await inFrame(page, frame, call);
    const list = readList(value);
    return list === null ? undefined : { ...held, ...list };
  } catch (cause) {
    if (cause instanceof NotReady) return undefined;
    throw cause;
  }
}

/** Runs `tap`, the phone's at `at`, with the list there kept shut, and gives that list. */
export async function tapOpens(page: WebContents, at: Point, tap: () => Promise<RemoteAnswer>) {
  let frame: Frame;
  try {
    // A page out of sight draws, and so tells what is where, only once it has the focus.
    const params = { enabled: true };
    await send(page, { method: "Emulation.setFocusEmulationEnabled", params });
    await drawn(page, await mainFrameOf(page));
    ({ frame } = await frameAt(page, at));
    await inFrame(page, frame, { script: SHUTS, args: [SHUT_MS], gives: "value" });
  } catch (cause) {
    if (cause instanceof NotReady) return { answer: "not-ready" as const, list: undefined };
    throw cause;
  }
  const answer = await tap();
  // A list whose press the page did not hear stays shut too, and the person taps again.
  const list = await listIn(page, frame);
  return { answer, list: answer === "sent" ? list : undefined };
}

/**
 * The list that has the focus, which an arrow or Enter would open on the computer. One in a frame
 * from another site counts only when a tap of the phone's put the focus there.
 */
export async function listInFocus(page: WebContents): Promise<OpenList | undefined> {
  try {
    const frame = await focusedFrame(page);
    const others = frame.session !== undefined;
    if (others && (await documentIn(page, frame)) !== followedOf(page).tapped) return undefined;
    await inFrame(page, frame, { script: FOCUSED, gives: "value" });
    return await listIn(page, frame);
  } catch (cause) {
    if (cause instanceof NotReady) return undefined;
    throw cause;
  }
}

/**
 * Chooses the option at `place` of `list`, or says that the list is no longer there. The presses
 * before it end, as the choice itself may make the page send its form.
 */
export async function chooseFrom(
  page: WebContents,
  list: OpenList,
  place: number,
): Promise<RemoteAnswer | "gone"> {
  let refused = refusal(page, list);
  if (refused !== undefined) return refused;
  // The tab can change hands while the page gets ready for the script.
  const before = () => {
    refused = refusal(page, list);
    if (refused !== undefined) throw new NotReady("the tab changed hands");
    textEndsPresses(page);
  };
  try {
    const call = { script: CHOOSES, args: [list.id, place], gives: "value", before } as const;
    const { value } = await inFrame(page, list.frame, call);
    return value === true ? "sent" : "gone";
  } catch (cause) {
    // The page may have taken the choice, as one that asks a question of its own on it has.
    if (cause instanceof NotReady) return refused ?? "unheard";
    throw cause;
  } finally {
    // A tap on a picture from before the choice goes nowhere.
    followedOf(page).changes += 1;
  }
}

/** Whether the field that has the focus takes text, so the phone's keyboard opens. */
export async function takesText(page: WebContents): Promise<boolean> {
  try {
    return (await fieldIn(page, await focusedFrame(page))) !== "none";
  } catch (cause) {
    if (cause instanceof NotReady) return false;
    throw cause;
  }
}
