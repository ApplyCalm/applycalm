// Acts on an element of the tab's latest read, as the agent asks, only when the action guard allows
// it (ARCHITECTURE §4.4 and §4.5). A change here is the owner's to read line by line (AGENTS.md,
// rule 28).
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, join, normalize, sep } from "node:path";
import type { ElementHandle, Page } from "playwright-core";
import type { Seen } from "./elements.ts";
import { type Act, type ActRefusal, decideAct, type Element as Control } from "./guard/act.ts";
import { withElement } from "./links.ts";
import { postsRefused } from "./posts.ts";
import { asAgent } from "./presses.ts";
import { hostOf, type PageReader, refusalAt } from "./snapshot.ts";

/** What one application allows its acts. */
export interface ActScope {
  /** The application's own folder, the one place a file may be uploaded from, by its path in it. */
  readonly folder: string;
  /** The hosts the person confirmed as the employer's for this application. */
  readonly confirmedHosts: readonly string[];
  /** The end of the turn that acts. Once it ends, no act changes the page. */
  readonly ended: AbortSignal;
}

/** The failure of an act whose turn has ended, which rises past the act's own failures. */
class TurnEnded extends Error {}

/** Fails when the turn has ended, as it may while an act finds its element. */
function stillAtWork(ended: AbortSignal): void {
  if (ended.aborted) throw new TurnEnded("The turn has ended.");
}

/**
 * `not_read`: the tab's page has not been read since it came. `not_a_file`: an upload names no
 * regular file. `no_such_option`: the <select> has no option of that value or label.
 */
type EngineRefusal = "no_page" | "not_read" | "not_a_file" | "no_such_option";

export type ActResult =
  | { readonly acted: true }
  /** `persons_tab`: the tab is the person's, so the act did not run (ARCHITECTURE §4.3). */
  | { readonly refused: ActRefusal | EngineRefusal | "persons_tab" }
  /** The tab goes to the person, with the reason of ARCHITECTURE §4.3. */
  | { readonly handoff: "button_needs_human" | "site_not_confirmed" }
  /** The act happened, and its page then sent its form to a new window, which the tab refused. */
  | { readonly handoff: "button_needs_human"; readonly pagePosted: true }
  /** Playwright's words for why the act did not happen, such as a field that never showed. */
  | { readonly failed: string };

const ACTED: ActResult = { acted: true };
// How long an act waits for its element to show and be ready, before it fails.
const ACT_MS = 5000;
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

/**
 * The parts of an element the engine reads on the page. The engine compiles without the page's
 * types, and the tests with them, so every node has the name this asks for.
 */
interface FocusNode {
  /** The open shadow root the node hosts, which may hold the element that has the focus. */
  readonly shadowRoot?: { readonly activeElement: FocusNode | null } | null;
}

interface PageNode extends FocusNode {
  readonly nodeName: string;
  /** The page the node is in, whose focus the engine follows down through open shadow roots. */
  readonly ownerDocument: { readonly activeElement: FocusNode | null } | null;
  readonly form?: unknown;
  readonly options?: ArrayLike<{ readonly value: string; readonly label: string }>;
}

/**
 * What the guard reads of an element: the read's role, name and groups, and its tag, type,
 * autocomplete, placeholder and form.
 */
async function controlOf(element: ElementHandle, seen: Seen): Promise<Control> {
  const { tag, inForm } = await element.evaluate((node: PageNode) => ({
    tag: node.nodeName,
    // The form a control belongs to, by its form attribute or the form around it.
    inForm: node.form !== undefined && node.form !== null,
  }));
  const type = await element.getAttribute("type");
  const autocomplete = await element.getAttribute("autocomplete");
  const placeholder = await element.getAttribute("placeholder");
  return {
    ...seen,
    tag,
    inForm,
    ...(type === null ? {} : { type }),
    ...(autocomplete === null ? {} : { autocomplete }),
    ...(placeholder === null ? {} : { placeholder }),
  };
}

type ElementAct = Exclude<Act, { kind: "scroll" }>;

/**
 * Chooses the option of a <select> whose value or label the agent named, as T3 Code does. A
 * dropdown a page draws itself needs clicks, so the act is refused and the tab stays the agent's,
 * as the owner chose on 2026-12-04. The turn may end while the options are read, so it is looked
 * at again after.
 */
async function choose(
  element: ElementHandle,
  control: Control,
  option: string,
  ended: AbortSignal,
) {
  if (control.tag.toLowerCase() !== "select") return { refused: "drawn_list" } satisfies ActResult;
  const options = await element.evaluate((node: PageNode) =>
    Array.from(node.options ?? [], ({ value, label }) => ({ value, label: label.trim() })),
  );
  const match =
    options.find(({ value }) => value === option) ??
    options.find(({ label }) => label === option.trim());
  if (match === undefined) return { refused: "no_such_option" } satisfies ActResult;
  stillAtWork(ended);
  await element.selectOption({ value: match.value }, { timeout: ACT_MS });
  return ACTED;
}

/** The act the guard allowed. Text is filled with no key, so no key can press a button. */
async function perform(
  element: ElementHandle,
  control: Control,
  act: ElementAct,
  ended: AbortSignal,
): Promise<ActResult> {
  const timeout = { timeout: ACT_MS };
  if (act.kind === "select") return choose(element, control, act.option, ended);
  if (act.kind === "type") await element.fill(act.text, timeout);
  else if (act.kind === "check") await element.setChecked(act.checked, timeout);
  else if (act.kind === "press") {
    // A key goes where the focus is, so one on an element that takes no focus would reach the
    // element that has it, perhaps a field only the person fills. A frame takes the key into its
    // own page, and a shadow host may hand it to a field in its root.
    await element.focus();
    const focused = await element.evaluate((node: PageNode) => {
      if (["IFRAME", "FRAME", "OBJECT", "EMBED"].includes(node.nodeName)) return false;
      let active = node.ownerDocument?.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return active === node;
    });
    if (!focused) return { refused: "not_focusable" };
    stillAtWork(ended);
    await element.press(act.key, timeout);
  } else if (act.kind === "upload") await element.setInputFiles(act.path, timeout);
  // ApplyCalm reads no playbook yet, so the guard allows no click.
  else return { handoff: "button_needs_human" };
  return ACTED;
}

/**
 * Playwright's first line on why the act failed, without the name of its call, and with the
 * folder's real path left out, so no path of the person's home reaches the provider.
 */
function failedAct(cause: unknown, folder: string): ActResult {
  if (!(cause instanceof Error) || cause instanceof TurnEnded) throw cause;
  const line = (cause.message.split("\n")[0] ?? "").replace(/^[\w.]+: /, "");
  return { failed: folder === "" ? line : line.replaceAll(folder, "the application's folder") };
}

interface OnElement {
  readonly act: ElementAct;
  readonly seen: Seen;
  readonly confirmedHosts: readonly string[];
  readonly folder: string;
  readonly ended: AbortSignal;
}

async function actOnElement(element: ElementHandle, on: OnElement): Promise<ActResult> {
  const frame = await element.ownerFrame();
  if (frame === null) return { refused: "unknown_element" };
  const control = await controlOf(element, on.seen);
  // Layer 6 reads the site of the frame that holds the element, not the tab's (§4.5).
  const decision = decideAct(on.act, control, {
    host: hostOf(frame.url()),
    confirmedHosts: on.confirmedHosts,
    playbook: undefined,
    applicationFolder: on.folder,
  });
  if (decision.verdict === "refuse") return { refused: decision.reason };
  if (decision.verdict === "handoff") return { handoff: decision.reason };
  stillAtWork(on.ended);
  return perform(element, control, on.act, on.ended).catch((cause: unknown) =>
    failedAct(cause, on.folder),
  );
}

async function scroll(tab: Page, direction: "up" | "down", scope: ActScope): Promise<ActResult> {
  const decision = decideAct({ kind: "scroll", direction }, undefined, {
    host: hostOf(tab.url()),
    confirmedHosts: scope.confirmedHosts,
    playbook: undefined,
    applicationFolder: scope.folder,
  });
  if (decision.verdict === "refuse") return { refused: decision.reason };
  stillAtWork(scope.ended);
  // A wheel turn scrolls as the person would, with no code run on the page.
  return tab.mouse.wheel(0, direction === "down" ? SCROLL_PX : -SCROLL_PX).then(
    () => ACTED,
    (cause: unknown) => failedAct(cause, ""),
  );
}

/** What an act whose page tried to send a form answers: the form is the person's (§4.4). */
const PAGE_POSTED: ActResult = { handoff: "button_needs_human", pagePosted: true };

/**
 * Takes `act` on the tab `reader` reads. A ref names an element only when the latest read showed
 * it, so the agent's text never reaches a locator (§4.5). An upload reads the file's real path.
 */
export async function actTab(reader: PageReader, scope: ActScope, asked: Act): Promise<ActResult> {
  const done = await reader.inRead(async (tab, seen, page) => {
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
    const handed = (answer: ActResult): ActResult =>
      "acted" in answer && postsRefused(page) > posted ? PAGE_POSTED : answer;
    if (act.kind === "scroll")
      return handed(await asAgent(page, () => scroll(tab, act.direction, scope)));
    const shown = seen.get(act.ref);
    if (shown === undefined) return { refused: "unknown_element" } satisfies ActResult;
    const on = {
      act,
      seen: shown,
      confirmedHosts: scope.confirmedHosts,
      folder,
      ended: scope.ended,
    };
    const found = await asAgent(page, () =>
      withElement(tab, act.ref, (element) => actOnElement(element, on)),
    );
    if (found.gone) return { refused: "unknown_element" } satisfies ActResult;
    return handed(found.value);
  });
  return done ?? { refused: "not_read" };
}
