// Acts on an element of the tab's latest read, as the agent asks, only when the action guard allows
// it (ARCHITECTURE §4.4 and §4.5). A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, join, normalize, sep } from "node:path";
import type { WebContents } from "electron";
import type { ElementHandle, Frame, Page } from "playwright-core";
import { talksBySocket } from "./agent-press.ts";
import { listOpens } from "./agent-press.ts";
import { agentUses } from "./box-owner.ts";
import { boxCame } from "./boxes.ts";
import { chooseCombobox, type FocusNode } from "./combobox.ts";
import { type Offered, waitNodeSlice } from "./combobox-probe.ts";
import { pressAnswer } from "./answer.ts";
import { drawnOver } from "./covered.ts";
import { drawnAtFile } from "./drawn-file.ts";
import type { Seen } from "./elements.ts";
import { giveFocus } from "./focus.ts";
import { answerGiven } from "./given.ts";
import { HEARD_MS, heldChange } from "./held-step.ts";
import {
  type Act,
  answerButton,
  type ActRefusal,
  decideAct,
  type Element as Control,
  type GuardPlaybook,
  listButton,
  pressedByBrowser,
} from "./guard/act.ts";
import { onConfirmedSite } from "./guard/site.ts";
import { controlOfRef } from "./labelled-control.ts";
import { stillDrawn } from "./labelled.ts";
import { isOwnRef } from "./labelled-refs.ts";
import { withElement } from "./links.ts";
import { besideButton } from "./opens-list.ts";
import { PersonsTab } from "./owner.ts";
import { postsRefused, workerStopped } from "./posts.ts";
import { agentMoves, asAgent } from "./presses.ts";
import { reachedFrom } from "./reach.ts";
import { type PageReader, refusalAt } from "./snapshot.ts";
import { pressOver, pressStep } from "./step.ts";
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
}

/** The failure of an act whose turn has ended, which rises past the act's own failures. */
class TurnEnded extends Error {}

/** Fails when the turn has ended or the person has taken control of the tab. */
function stillAtWork(ended: AbortSignal, mayDrive?: () => void): void {
  if (ended.aborted) throw new TurnEnded("The turn has ended.");
  mayDrive?.();
}

/**
 * `not_read`: the tab's page has not been read since it came. `page_box`: a box that waits for the
 * person holds the page. `not_a_file`: an upload names no
 * regular file. `no_such_option`: the <select> has no option of that value or label.
 * `answer_not_kept`: a button or an option was pressed, and the page does not show it as the answer.
 * `focus_taken`: the page moved the focus on from the element, as a notice does until it is answered.
 */
type EngineRefusal =
  | "no_page"
  | "not_read"
  | "page_box"
  | "not_a_file"
  | "no_such_option"
  | "field_changed"
  | "answer_not_kept"
  | "focus_taken";

type ActAnswer =
  | { readonly acted: true }
  /** `persons_tab`: the tab is the person's, so the act did not run (ARCHITECTURE §4.3). */
  | { readonly refused: ActRefusal | EngineRefusal | "persons_tab" }
  /** The page's own list has no such option, with what it offers, as no read shows a closed one's. */
  | ({ readonly refused: "no_such_option" } & Offered)
  /**
   * The act is the person's, for the reason of ARCHITECTURE §4.3. A fill turn gives them the tab
   * at once for a button, and at the agent's ac_handoff for a field off the site.
   */
  | { readonly handoff: "button_needs_human" | "site_not_confirmed" }
  /** A field in a frame off the site goes to the person, and the page holding the frame is on it. */
  | { readonly handoff: "site_not_confirmed"; readonly pageConfirmed: true }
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
// How long an act waits for its element to show and be ready, before it fails.
const ACT_MS = 5000;
// How long Playwright may take to say whether an element is still the one the agent read.
const NAMED_MS = 1000;
// A scroll moves the page this far, most of a screen of the tab.
const SCROLL_PX = 600;

const isMissing = (cause: unknown) =>
  cause instanceof Error &&
  "code" in cause &&
  (cause.code === "ENOENT" || cause.code === "ENOTDIR");

/** The file's real path, every link followed, or nothing when it is not a regular file. */
async function realFile(path: string): Promise<string | undefined> {
  try {
    const real = await realpath(path);
    return (await stat(real)).isFile() ? real : undefined;
  } catch (cause) {
    if (isMissing(cause)) return undefined;
    throw cause;
  }
}

/** The act, with the real path of the file an upload names, and the folder's real path. */
interface Resolved {
  readonly act: Act;
  readonly folder: string;
}

type Unresolved = { readonly refused: "not_a_file" | "outside_application_folder" };

/** `act` with its file's real path, or why an upload names no file of the folder. */
async function resolve(act: Act, folder: string): Promise<Resolved | Unresolved> {
  if (act.kind !== "upload") return { act, folder };
  // The agent names a file by its path in the folder, so no path of the person's home reaches the
  // provider, as the owner chose on 2026-12-02. A path out of it is refused before the disk is
  // asked, so no answer tells whether a file there exists. The guard asks where a link leads.
  const named = normalize(act.path);
  if (isAbsolute(named) || named.split(sep)[0] === "..")
    return { refused: "outside_application_folder" };
  const file = await realFile(join(folder, named));
  if (file === undefined) return { refused: "not_a_file" };
  return { act: { ...act, path: file }, folder: await realpath(folder) };
}

interface PageNode extends FocusNode {
  /** The page the node is in, whose focus the engine follows down through open shadow roots. */
  readonly ownerDocument: { readonly activeElement: FocusNode | null } | null;
  readonly options?: ArrayLike<{ readonly value: string; readonly label: string }>;
}

type ElementAct = Exclude<Act, { kind: "scroll" }>;

interface PerformState {
  readonly page: WebContents;
  readonly ended: AbortSignal;
  readonly mayDrive?: (() => void) | undefined;
  /** Aborted once the turn ends or the person takes the tab. */
  readonly stops: AbortSignal;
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
 * on any site, whose value or label the agent named. Any other drawn list stays refused as
 * `drawn_list`, so the tab stays the agent's. The turn may end while options are read, so it is
 * checked again before acting.
 */
async function choose(
  element: ElementHandle,
  control: Control,
  option: string,
  state: PerformState,
): Promise<ActResult> {
  if (control.tag.toLowerCase() !== "select") {
    if (!opensDrawnList(control)) return { refused: "drawn_list" };
    return chooseCombobox(element, control, option, { ...workingOf(state), timeout: ACT_MS });
  }
  const options = await element.evaluate((node: PageNode) =>
    Array.from(node.options ?? [], ({ value, label }) => ({ value, label: label.trim() })),
  );
  const match =
    options.find(({ value }) => value === option) ??
    options.find(({ label }) => label === option.trim());
  if (match === undefined) return { refused: "no_such_option" };
  await heldChange(element, workingOf(state), async () => {
    await element.selectOption({ value: match.value }, waitOf(state));
    agentUses(state.page);
  });
  return ACTED;
}

/** Whether the agent may choose in the list the page draws for `control`. */
const opensDrawnList = (control: Control): boolean =>
  control.tag.toLowerCase() !== "select" && (control.role === "combobox" || listButton(control));

// The refusals of an act that picked nothing, though its page may have sent something meanwhile.
const UNPICKED = new Set<string>(["sensitive_field", "no_such_option", "focus_taken"]);

// Inputs whose answer an arrow key changes, as it goes to the next choice, number or day.
const STEPPED = new Set("radio number date time datetime-local month week".split(" "));
// Fields that Home and End set to their least and most too.
const MEASURED = new Set(["slider", "spinbutton"]);

/**
 * Whether `key` can choose in `control` while its list asks its site for nothing: any key in a
 * <select>, on a slider or a number, an arrow key on a choice or a date, and Tab in a combobox, as many
 * lists pick the option their keys stand on.
 */
const keyPicks = ({ role, tag, type }: Control, key: string): boolean =>
  tag.toLowerCase() === "select" ||
  type?.toLowerCase() === "range" ||
  MEASURED.has(role) ||
  (STEPPED.has(type?.toLowerCase() ?? "") && key.startsWith("Arrow")) ||
  (role === "combobox" && key === "Tab");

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

/** Runs `give`, which gives `field` a file or a tick, and waits for what its page then sends. */
async function giveAnswer(field: ElementHandle, state: PerformState, give: () => Promise<void>) {
  const working = workingOf(state);
  await answerGiven(state.page, field);
  working.stillAtWork();
  await asAgent(state.page, give);
  agentUses(state.page);
  // The agent's next act ends the wait for it.
  await waitNodeSlice(HEARD_MS, state.ended);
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
    return keyPicks(control, act.key)
      ? heldChange(element, working, press)
      : asAgent(state.page, press);
  }
  if (act.kind === "upload")
    return giveAnswer(element, state, () => element.setInputFiles(act.path, timeout));
  // The page hears a click on that label too, and may send its form for it.
  if (act.kind === "check" && control.inOthersLabel !== true)
    return giveAnswer(element, state, () => element.setChecked(act.checked, timeout));
  const change = async () => {
    if (act.kind === "type") await element.fill(act.text, timeout);
    else await element.setChecked(act.checked, timeout);
    agentUses(state.page);
  };
  if (act.kind === "check") await heldChange(element, working, change);
  else await asAgent(state.page, change);
  return ACTED;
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
  /** Whether a read of the document found the element the person's. */
  readonly persons: boolean;
  readonly confirmedSites: readonly string[];
  readonly folder: string;
  readonly ended: AbortSignal;
  readonly mayDrive?: (() => void) | undefined;
  readonly stops: AbortSignal;
  readonly playbookFor?: ((url: string) => GuardPlaybook | undefined) | undefined;
}

// The roles of the elements an act presses or opens by script, each checked just before.
const PRESSED_ROLES = ["button", "checkbox", "combobox", "radio", "switch"] as const;

/**
 * Whether the element of `ref` still has the role and name the agent read, so a page that changes
 * it in place gets no press meant for another. It asks Playwright, as a new snapshot of the element
 * would make every other ref of the read name nothing.
 */
async function stillNamed({ tab, seen }: OnElement, ref: string): Promise<boolean> {
  if (isOwnRef(ref)) return stillDrawn(tab, ref);
  const role = PRESSED_ROLES.find((one) => one === seen.role);
  if (role === undefined) return false;
  // A read leaves out a name past 900 characters, so one it shows none of has none or a long one.
  const name = seen.name === "" ? /^$|^.{901}/s : seen.name;
  const same = tab.locator(`aria-ref=${ref}`).and(tab.getByRole(role, { name, exact: true }));
  try {
    await same.waitFor({ state: "attached", timeout: NAMED_MS });
    return true;
  } catch {
    // The page renamed it, or its frame moved on, so the ref names nothing the agent read.
    return false;
  }
}

/**
 * The act is the person's, for `reason`. A field refused in a frame says when the page holding
 * the frame is on a confirmed site, as the agent may then ask about that page's own fields.
 */
function handedOver(
  reason: "button_needs_human" | "site_not_confirmed",
  frame: Frame,
  confirmedSites: readonly string[],
): ActResult {
  const framed = reason === "site_not_confirmed" && frame.parentFrame() !== null;
  return framed && onConfirmedSite(frame.page().url(), confirmedSites)
    ? { handoff: reason, pageConfirmed: true }
    : { handoff: reason };
}

/** What the guard reads of `element`, with the words beside a button that opens a list. */
async function readControl(element: ElementHandle, on: OnElement): Promise<Control> {
  const read = await controlOfRef(on.tab, on.act.ref, element, on.seen);
  const control = { ...read, persons: on.persons };
  if (on.act.kind !== "select" || !listButton(control)) return control;
  const beside = await besideButton(on.tab, on.all, on.act.ref);
  return beside === undefined ? control : { ...control, beside };
}

/** What the act answers when the guard does not let the agent take it on `control` of `frame`. */
function notAllowed(on: OnElement, control: Control, frame: Frame): ActResult | undefined {
  const matched = on.playbookFor?.(frame.url());
  // Layer 3 holds what follows any press, so no request a playbook names lets another submit through.
  const playbook = matched === undefined ? undefined : { ...matched, submitRequests: [] };
  // Layer 6 reads the site of the frame that holds the element, not the tab's (§4.5).
  const decision = decideAct(on.act, control, {
    page: frame.url(),
    confirmedSites: on.confirmedSites,
    playbook,
    applicationFolder: on.folder,
    bySocket: [on.page, ...reachedFrom(on.page)].some(talksBySocket),
  });
  if (decision.verdict === "refuse") return { refused: decision.reason };
  return decision.verdict === "handoff"
    ? handedOver(decision.reason, frame, on.confirmedSites)
    : undefined;
}

async function actOnElement(
  element: ElementHandle,
  on: OnElement,
  ready = false,
): Promise<ActResult> {
  const frame = await element.ownerFrame();
  if (frame === null) return { refused: "unknown_element" };
  const control = await readControl(element, on);
  const refused = notAllowed(on, control, frame);
  if (refused !== undefined) return refused;
  const presses = on.act.kind === "click" || (on.act.kind === "check" && answerButton(control));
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
    const drawnAt = await drawnAtFile(element);
    if (drawnAt === "unread") return { refused: "not_a_file_field" };
    const looks = notAllowed(on, { ...control, drawnAt }, frame);
    if (looks !== undefined) return looks;
  }
  const drawn = checks && !hidden ? await drawnOver(element, waitOf(on)) : undefined;
  // What is drawn over a box may read as a button that sends, as over one the page hides.
  const sends = drawn === undefined ? undefined : notAllowed(on, { ...control, drawn }, frame);
  if (sends !== undefined) return sends;
  // No press can reach a box its page hides or draws over, so the tick goes to the control itself.
  const ticks = checks && (hidden || drawn !== undefined);
  if ((presses || opens || hidden || ticks) && !(await stillNamed(on, on.act.ref)))
    return { refused: "unknown_element" };
  stillAtWork(on.ended, on.mayDrive);
  // The person may take the tab while a press or a tick waits for its page.
  if (on.act.kind === "check" && ticks) return tick(element, on.act.checked, workingOf(on));
  return perform(element, control, on.act, on);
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
  const done = await reader.inRead(async (tab, seen, page, guarded) => {
    const waited = await afterPress(page, scope);
    if (waited !== undefined) return waited;
    // The file is resolved in the act's own turn, so little time passes before Chromium opens it.
    const resolved = await resolve(asked, scope.folder);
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
      page,
      tab,
      act,
      seen: shown,
      all: seen,
      persons: guarded.get(act.ref) === keyOf(shown),
      confirmedSites: scope.confirmedSites,
      folder,
      ended: scope.ended,
      mayDrive: scope.mayDrive,
      stops: AbortSignal.any([scope.ended, ...(scope.taken === undefined ? [] : [scope.taken])]),
      playbookFor: scope.playbookFor,
    };
    const found = await agentMoves(() =>
      withElement(tab, act.ref, (element) =>
        actOnElement(element, on).catch((cause: unknown) =>
          failedAct(stopOf(on, cause), on.folder),
        ),
      ),
    );
    if (found.gone) return { refused: "unknown_element" } satisfies ActResult;
    return withBox(page, handed(found.value));
  });
  return done ?? { refused: reader.boxWaits() ? "page_box" : "not_read" };
}
