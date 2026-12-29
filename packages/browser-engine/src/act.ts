// Acts on an element of the tab's latest read, as the agent asks, only when the action guard allows
// it (ARCHITECTURE §4.4 and §4.5). A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import type { WebContents } from "electron";
import type { ElementHandle, Frame, Page } from "playwright-core";
import { resolveFile } from "./act-file.ts";
import { listOpens, talksBySocket } from "./agent-press.ts";
import { agentUses } from "./box-owner.ts";
import { boxCame } from "./boxes.ts";
import { chooseCombobox } from "./combobox.ts";
import type { Offered } from "./combobox-probe.ts";
import { pressAnswer } from "./answer.ts";
import { drawnOver } from "./covered.ts";
import { drawnAtFile } from "./drawn-file.ts";
import type { Seen } from "./elements.ts";
import { fileByButton } from "./file-button.ts";
import { giveFocus } from "./focus.ts";
import { addressOf, handedOver } from "./frame-site.ts";
import { heldChange, holdOnFile, leaveForList, leftChange, typedChange } from "./held-step.ts";
import {
  type Act,
  answerButton,
  type ActRefusal,
  decideAct,
  type Element as Control,
  type GuardPlaybook,
  listButton,
  onlyTheirs,
  pressedByBrowser,
  pressesIt,
} from "./guard/act.ts";
import { keyPicks, stepsFirst } from "./leaves-first.ts";
import { controlOfRef } from "./labelled-control.ts";
import { withElement } from "./links.ts";
import { foundTheirs, mark } from "./marks.ts";
import { wordsAtButton } from "./opens-list.ts";
import { chosenIn, type OptionAt, opensDrawnList } from "./options.ts";
import { PersonsTab } from "./owner.ts";
import { postsRefused, workerStopped } from "./posts.ts";
import { agentMoves, asAgent } from "./presses.ts";
import { reachedFrom } from "./reach.ts";
import type { ActAt, EngineRefusal, YesRefusal } from "./refusals.ts";
import { showsTyped } from "./shows-typed.ts";
import { type PageReader, refusalAt } from "./snapshot.ts";
import type { SliderNumbers } from "./slider.ts";
import { pressOver, pressStep } from "./step.ts";
import { stillNamed } from "./still-named.ts";
import { tick } from "./tick.ts";
import { keyOf } from "./values.ts";

/** What one application allows its acts. */
export interface ActScope {
  /** The application's own folder, the one place a file may be uploaded from, by its path in it. */
  readonly folder: string;
  /** The addresses of the site cards the person confirmed for this application. */
  readonly confirmedSites: readonly string[];
  /** The end of the turn that acts. Once it ends, no act changes the page. */
  readonly ended: AbortSignal;
  /** Throws `PersonsTab` once the person has taken control or pressed Send it. */
  readonly mayDrive?: () => void;
  /** Aborted once the person takes the tab, which stops an act that waits for its element. */
  readonly taken?: AbortSignal | undefined;
  /** Matches a frame URL to its playbook for the action guard, when the app ships playbooks. */
  readonly playbookFor?: (url: string) => GuardPlaybook | undefined;
  /**
   * Asked once every check has passed, just before the act changes the page. What it gives in
   * answer stops the act. It never lets through what the guard refuses, and a scroll doesn't ask.
   */
  readonly before?: ((at: ActAt) => YesRefusal | undefined) | undefined;
}

/** The failure of an act whose turn has ended, which rises past the act's own failures. */
class TurnEnded extends Error {}

/** Fails when the turn has ended or the person has taken control of the tab. */
function stillAtWork(ended: AbortSignal, mayDrive?: () => void): void {
  if (ended.aborted) throw new TurnEnded("The turn has ended.");
  mayDrive?.();
}

type ActAnswer =
  /** `rewritten`: a box the agent typed in shows another text, or can't be read (shows-typed.ts). */
  | { readonly acted: true; readonly rewritten?: true }
  /** `persons_tab`: the tab is the person's, so the act did not run (ARCHITECTURE §4.3). */
  | { readonly refused: ActRefusal | EngineRefusal | YesRefusal | "persons_tab" }
  /** The numbers of a slider that cannot show the one the agent typed. */
  | ({ readonly refused: "not_on_slider" } & SliderNumbers)
  /** What the page's own list offers, as no read shows a closed one's, or a second list it opened. */
  | ({ readonly refused: "no_such_option" | "answer_not_kept" } & Offered)
  /**
   * The act is the person's, for the reason of ARCHITECTURE §4.3. A fill turn gives them the tab
   * at once for a button, and at the agent's ac_handoff for a field off the site.
   */
  | { readonly handoff: "button_needs_human" | "site_not_confirmed" }
  /**
   * A field in a frame off the site goes to the person, and the page holding the frame is on it.
   * `frame` is the frame's web address, when it has one the person can be asked about.
   */
  | {
      readonly handoff: "site_not_confirmed";
      readonly pageConfirmed: true;
      readonly frame?: string;
    }
  /** The person was just asked about such a frame's site, as a fill turn does (job-fill.ts). */
  | { readonly handoff: "site_not_confirmed"; readonly frameAsked: true }
  /**
   * The act happened, and its page then sent its form, which the tab refused. `kept` is false when
   * the page does not show the answer the act was to give, or leaves before it can be read.
   */
  | { readonly handoff: "button_needs_human"; readonly pagePosted: true; readonly kept?: false }
  /** Playwright's words for why the act did not happen, such as a field that never showed. */
  | { readonly failed: string };

/** What came of an act, and whether the page opened a box that no act told of yet (§4.3). */
export type ActResult = ActAnswer & { readonly openedBox?: true };

const ACTED: ActResult = { acted: true };
const REWRITTEN: ActResult = { acted: true, rewritten: true };
// What a text is read back from. Another box says what it shows to the next read alone.
const READ_BACK = new Set(["input", "textarea"]);
// How long an act waits for its element to show and be ready, before it fails.
const ACT_MS = 5000;
// A scroll moves the page this far, most of a screen of the tab.
const SCROLL_PX = 600;

type ElementAct = Exclude<Act, { kind: "scroll" }>;

interface PerformState {
  readonly page: WebContents;
  readonly ended: AbortSignal;
  readonly mayDrive?: (() => void) | undefined;
  /** Aborted once the turn ends or the person takes the tab. */
  readonly stops: AbortSignal;
  /** The option to choose in a <select>. A list the page draws has none before it opens. */
  readonly option?: OptionAt | undefined;
  /** The number typed onto a slider, as the slider writes it. */
  readonly number?: string;
  readonly before?: ActScope["before"];
}

/** How long Playwright waits for an element, and what stops it before it changes the page. */
const waitOf = ({ stops }: Pick<PerformState, "stops">) => ({ timeout: ACT_MS, signal: stops });

const workingOf = ({ page, ended, mayDrive, stops }: PerformState) => ({
  page,
  ended: stops,
  stillAtWork: () => stillAtWork(ended, mayDrive),
});

/**
 * Chooses the option of a <select>, or of a guarded ARIA combobox or button that opens a list box
 * on any site, whose value or label the agent named. A <select> takes the very option found, so one
 * the page changed since is not chosen. Of a list the page draws the person said yes to the words
 * the agent named, so with `before` only an option that shows those words is chosen.
 */
async function choose(
  element: ElementHandle,
  control: Control,
  named: string,
  state: PerformState,
): Promise<ActResult> {
  if (state.option === undefined) {
    const byWords = state.before !== undefined;
    const working = { ...workingOf(state), timeout: ACT_MS, byWords };
    await leaveForList(working, element);
    return chooseCombobox(element, control, named, working);
  }
  const { value, label, place: index } = state.option;
  await heldChange(element, workingOf(state), async () => {
    await element.selectOption({ value, label, index }, waitOf(state));
    agentUses(state.page);
  });
  return ACTED;
}

// The refusals of an act that picked nothing, though its page may have sent something meanwhile.
const UNPICKED = new Set(
  "sensitive_field bank_number no_such_option not_on_slider focus_taken".split(" "),
);

// Keys that can take the focus from the field they are pressed in.
const LEAVES = new Set(["Tab", "Escape"]);

/** Presses `key` on `element` itself, or says why nothing was pressed. */
async function pressKey(
  element: ElementHandle,
  key: string,
  state: PerformState,
): Promise<ActResult> {
  // A key goes where the focus is, so one on a field that takes no focus, such as a disabled
  // one, would reach the element that has it, perhaps a field only the person fills.
  const focus = await giveFocus(element, () => stillAtWork(state.ended, state.mayDrive));
  if (focus !== "held") return { refused: focus === "taken" ? "focus_taken" : "not_focusable" };
  stillAtWork(state.ended, state.mayDrive);
  await element.press(key, waitOf(state));
  agentUses(state.page);
  return ACTED;
}

/** The act the guard allowed. Text is filled with no key, so no key can press a button. */
async function perform(
  element: ElementHandle,
  control: Control,
  act: ElementAct,
  state: PerformState,
): Promise<ActResult> {
  const timeout = waitOf(state);
  const working = workingOf(state);
  if (opensDrawnList(control)) listOpens(state.page);
  if (act.kind === "select") return choose(element, control, act.option, state);
  if (act.kind === "check" && answerButton(control))
    return pressAnswer(element, control.role, act.checked, working);
  if (act.kind === "click") {
    const pressed = await pressStep(element, pressedByBrowser(control), state.page, working);
    return pressed ? ACTED : { handoff: "button_needs_human" };
  }
  if (act.kind === "press") {
    const press = () => pressKey(element, act.key, state);
    if (keyPicks(control, act.key)) return heldChange(element, working, press);
    const stays = LEAVES.has(act.key) ? undefined : element;
    return leftChange(working, () => asAgent(state.page, press), stays);
  }
  const change = async () => {
    if (act.kind === "type") await element.fill(state.number ?? act.text, timeout);
    else if (act.kind === "check") await element.setChecked(act.checked, timeout);
    else await element.setInputFiles(act.path, timeout);
    agentUses(state.page);
  };
  // The page hears a tick, its label's click and a slider's move, and may send its form for each.
  if (act.kind === "check" || state.number !== undefined)
    await heldChange(element, working, change);
  else if (act.kind === "upload") await heldChange(element, working, change, holdOnFile);
  else await typedChange(element, act.text, working, change);
  if (act.kind !== "type" || !READ_BACK.has(control.tag.toLowerCase())) return ACTED;
  if (await showsTyped(element, state.number ?? act.text, state.stops)) return ACTED;
  // A slider writes a number in one way, so another one is another answer.
  return state.number === undefined ? REWRITTEN : { refused: "answer_not_kept" };
}

/** Why an act of `on` stopped: its turn ended or the tab is the person's, before any other cause. */
function stopOf({ ended, mayDrive }: PerformState, cause: unknown): unknown {
  try {
    stillAtWork(ended, mayDrive);
    return cause;
  } catch (stopped) {
    return stopped;
  }
}

/**
 * Playwright's first line on why the act failed, without the name of its call, and with the
 * folder's real path left out, so no path of the person's home reaches the provider.
 */
function failedAct(cause: unknown, folder: string): ActResult {
  if (cause instanceof PersonsTab) return { refused: "persons_tab" };
  if (!(cause instanceof Error) || cause instanceof TurnEnded) throw cause;
  const line = (cause.message.split("\n")[0] ?? "").replace(/^[\w.]+: /, "");
  return { failed: folder === "" ? line : line.replaceAll(folder, "the application's folder") };
}

interface OnElement {
  readonly page: WebContents;
  readonly tab: Page;
  readonly act: ElementAct;
  readonly seen: Seen;
  /** Every element of that read, by its ref. */
  readonly all: ReadonlyMap<string, Seen>;
  /** Whether a read of the document found the element, or the list under it, the person's. */
  readonly persons: (element: ElementHandle, read: Control) => Promise<boolean>;
  /** Marks the element the person's, so later reads hide its value and later acts leave it. */
  readonly nowTheirs: (element: ElementHandle, control: Control) => Promise<void>;
  readonly confirmedSites: readonly string[];
  readonly folder: string;
  readonly ended: AbortSignal;
  readonly mayDrive?: (() => void) | undefined;
  readonly stops: AbortSignal;
  readonly playbookFor?: ((url: string) => GuardPlaybook | undefined) | undefined;
  readonly before?: ActScope["before"];
  readonly shownNow: PageReader["shownNow"];
  /** The act left the field typed in last, and the page was read again since. */
  readonly left?: boolean;
  /** The act went to its box, which was read-only, and the page was read again since. */
  readonly opened?: boolean;
}

/** `on` as the page shows it now, or nothing when its element is gone or has another name. */
async function onNow(on: OnElement): Promise<OnElement | undefined> {
  const all = await on.shownNow(on.tab);
  const seen = all?.get(on.act.ref);
  if (all === undefined || seen === undefined || keyOf(seen) !== keyOf(on.seen)) return undefined;
  return { ...on, seen, all };
}

/** What the guard reads of `element`, with the words beside and over a button that opens a list. */
async function readControl(element: ElementHandle, on: OnElement): Promise<Control> {
  const read = await controlOfRef(on.tab, on.act.ref, element, on.seen);
  const control = { ...read, persons: await on.persons(element, read) };
  if (on.act.kind !== "select" || !listButton(control)) return control;
  const { asks = control.name, ...words } = await wordsAtButton(on.tab, on.all, on.act.ref);
  const asked = { ...control, ...words };
  // An answer in its name may hide what it asks, as in "Number 5", so its label is judged too.
  const persons = onlyTheirs({ ...asked, name: asks, role: "combobox" });
  return persons ? { ...asked, persons } : asked;
}

/** An element, the frame that holds it, and the address whose site it is on (frame-site.ts). */
interface FrameAt {
  readonly element: ElementHandle;
  readonly frame: Frame;
  readonly address: string;
}

/** What the act answers when the guard does not let the agent take it on `control` in `at`. */
async function notAllowed(
  on: OnElement,
  control: Control,
  at: FrameAt,
): Promise<ActResult | undefined> {
  const matched = on.playbookFor?.(at.address);
  // Layer 3 holds what follows any press, so no request a playbook names lets another submit through.
  const playbook = matched === undefined ? undefined : { ...matched, submitRequests: [] };
  // Layer 6 reads the site of the frame that holds the element, not the tab's (§4.5).
  const decision = decideAct(on.act, control, {
    page: at.address,
    confirmedSites: on.confirmedSites,
    playbook,
    applicationFolder: on.folder,
    bySocket: [on.page, ...reachedFrom(on.page)].some(talksBySocket),
  });
  if (decision.verdict === "refuse") {
    // What the agent said the field asks is in no later read, and tells whose it is as its words do.
    if (decision.reason === "sensitive_field") await on.nowTheirs(at.element, control);
    return { refused: decision.reason };
  }
  return decision.verdict === "handoff"
    ? handedOver(decision.reason, at, on.confirmedSites)
    : undefined;
}

/**
 * What stops the act on `element` as its person is asked: the guard, once more, or `before`. Both
 * judge what the page shows now, as the words around an element can change while its card waits.
 */
async function stoppedNow(
  element: ElementHandle,
  on: OnElement,
  at: FrameAt,
  option: OptionAt | undefined,
): Promise<ActResult | undefined> {
  if (on.before === undefined) return undefined;
  const now = await onNow(on);
  if (now === undefined) return { refused: "unknown_element" };
  const control = await readControl(element, now);
  const refused = await notAllowed(on, control, at);
  if (refused !== undefined) return refused;
  stillAtWork(on.ended, on.mayDrive);
  const { address } = at;
  const stopped = on.before({ address, control, ...(option === undefined ? {} : { option }) });
  return stopped === undefined ? undefined : { refused: stopped };
}

/** Takes the act of `on` from its first check on, as the page may show or ask something else since. */
async function again(element: ElementHandle, on: OnElement): Promise<ActResult> {
  const now = await onNow(on);
  return now === undefined ? { refused: "unknown_element" } : actOnElement(element, now);
}

async function actOnElement(
  element: ElementHandle,
  on: OnElement,
  ready = false,
): Promise<ActResult> {
  const frame = await element.ownerFrame();
  if (frame === null) return { refused: "unknown_element" };
  const control = await readControl(element, on);
  const at = { element, frame, address: await addressOf(frame) };
  const refused = await notAllowed(on, control, at);
  if (refused !== undefined) return refused;
  const presses = pressesIt(on.act, control);
  if (presses && !ready) {
    stillAtWork(on.ended, on.mayDrive);
    await element.hover({ trial: true, ...waitOf(on) });
    stillAtWork(on.ended, on.mayDrive);
    return actOnElement(element, on, true);
  }
  // Any other list is refused as drawn, so only one the agent may choose in is asked about.
  const opens = on.act.kind === "select" && opensDrawnList(control);
  const hidden = control.hidden === true;
  const checks = on.act.kind === "check" && !presses;
  const lies = on.act.kind === "upload" && !hidden;
  // Reading what is drawn there scrolls the page.
  if (checks || lies) stillAtWork(on.ended, on.mayDrive);
  if (lies) {
    const drawnAt = await drawnAtFile(element, { own: presses });
    if (drawnAt === "unread") return { refused: "not_a_file_field" };
    const looks = await notAllowed(on, { ...control, drawnAt }, at);
    if (looks !== undefined) return looks;
  }
  const drawn = checks && !hidden ? await drawnOver(element, waitOf(on)) : undefined;
  // What is drawn over a box may read as a button that sends, as over one the page hides.
  const sends = drawn === undefined ? undefined : await notAllowed(on, { ...control, drawn }, at);
  if (sends !== undefined) return sends;
  // No press can reach a box its page hides or draws over, so the tick goes to the control itself.
  const ticks = checks && (hidden || drawn !== undefined);
  if ((presses || opens || hidden || ticks) && !(await stillNamed(on.tab, on.act.ref, on.seen)))
    return { refused: "unknown_element" };
  const chosen = await chosenIn(element, control, on.act);
  if ("refused" in chosen) return chosen;
  const stopped = await stoppedNow(element, on, at, chosen.option);
  if (stopped !== undefined) return stopped;
  const first = await stepsFirst(element, { ...on, control }, workingOf(on));
  if (first !== undefined) return "refused" in first ? first : again(element, { ...on, ...first });
  stillAtWork(on.ended, on.mayDrive);
  // The person may take the tab while a press or a tick waits for its page.
  if (on.act.kind === "upload" && presses) {
    const judge = (field: Control) => notAllowed(on, field, at);
    return fileByButton({ button: element, control, path: on.act.path, judge }, workingOf(on));
  }
  if (on.act.kind === "check" && ticks) return tick(element, on.tab, on.act, workingOf(on));
  return perform(element, control, on.act, { ...on, ...chosen });
}

async function scroll(
  tab: Page,
  page: WebContents,
  direction: "up" | "down",
  scope: ActScope,
): Promise<ActResult> {
  const decision = decideAct({ kind: "scroll", direction }, undefined, {
    page: tab.url(),
    confirmedSites: scope.confirmedSites,
    playbook: undefined,
    applicationFolder: scope.folder,
  });
  if (decision.verdict === "refuse") return { refused: decision.reason };
  try {
    stillAtWork(scope.ended, scope.mayDrive);
  } catch (cause) {
    return failedAct(cause, "");
  }
  // A wheel turn scrolls as the person would, with no code run on the page.
  return tab.mouse.wheel(0, direction === "down" ? SCROLL_PX : -SCROLL_PX).then(
    () => {
      agentUses(page);
      return ACTED;
    },
    (cause: unknown) => failedAct(cause, ""),
  );
}

/** `answer`, and that the page opened a box. The agent hears nothing more of the person's tab. */
function withBox(page: WebContents, answer: ActResult): ActResult {
  if ("refused" in answer && answer.refused === "persons_tab") return answer;
  return boxCame(page) ? { ...answer, openedBox: true } : answer;
}

/** What an act whose page tried to send a form answers: the form is the person's (§4.4). */
const PAGE_POSTED = { handoff: "button_needs_human", pagePosted: true } as const;

/** Waits for the end of the agent's last press on `page`, or says why no act may follow it. */
const afterPress = (page: WebContents, { ended, mayDrive }: ActScope) =>
  pressOver(page, { ended, stillAtWork: () => stillAtWork(ended, mayDrive) }).then(
    () => undefined,
    (cause: unknown) => failedAct(cause, ""),
  );

/**
 * Takes `act` on the tab `reader` reads. A ref names an element only when the latest read showed
 * it, so the agent's text never reaches a locator (§4.5). An upload reads the file's real path.
 */
export async function actTab(reader: PageReader, scope: ActScope, asked: Act): Promise<ActResult> {
  const done = await reader.inRead(async (tab, seen, page, found) => {
    const waited = await afterPress(page, scope);
    if (waited !== undefined) return waited;
    // The file is resolved in the act's own turn, so little time passes before Chromium opens it.
    const resolved = await resolveFile(asked, scope.folder);
    if ("refused" in resolved) return resolved;
    const { act, folder } = resolved;
    // The tab may have left its page since its latest read.
    const away = refusalAt(tab.url());
    if (away !== undefined) return { refused: away } satisfies ActResult;
    // Input while the act runs is the agent's, so no form the page then sends counts as pressed.
    // Chromium asks for a new window while the act's events run, so before the act ends (§4.5).
    const posted = postsRefused(page);
    const handed = (answer: ActResult): ActResult => {
      if ("handoff" in answer) return answer;
      // Its reason tells the agent more. The form its page sent has a line in the feed.
      if ("refused" in answer && UNPICKED.has(answer.refused)) return answer;
      const stopped = workerStopped(page);
      if (postsRefused(page) === posted && !stopped) return answer;
      return "acted" in answer ? PAGE_POSTED : { ...PAGE_POSTED, kept: false };
    };
    if (act.kind === "scroll")
      return withBox(
        page,
        handed(await asAgent(page, () => scroll(tab, page, act.direction, scope))),
      );
    const shown = seen.get(act.ref);
    if (shown === undefined) return { refused: "unknown_element" } satisfies ActResult;
    const on = {
      ...scope,
      page,
      tab,
      act,
      seen: shown,
      all: seen,
      persons: foundTheirs.bind(undefined, found, [act.ref, shown]),
      nowTheirs: async (element: ElementHandle, control: Control) => {
        for (const refs of [found.theirs, found.guarded]) refs.set(act.ref, keyOf(shown));
        await mark(found, { ref: act.ref, seen: shown, read: control }, element);
      },
      folder,
      stops: AbortSignal.any([scope.ended, ...(scope.taken === undefined ? [] : [scope.taken])]),
      shownNow: reader.shownNow,
    };
    const lookup = await agentMoves(() =>
      withElement(tab, act.ref, (element) =>
        actOnElement(element, on).catch((cause: unknown) =>
          failedAct(stopOf(on, cause), on.folder),
        ),
      ),
    );
    if (lookup.gone) return { refused: "unknown_element" } satisfies ActResult;
    return withBox(page, handed(lookup.value));
  });
  return done ?? { refused: reader.boxWaits() ? "page_box" : "not_read" };
}
