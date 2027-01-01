// Layers 1, 2 and 6 of the action guard for acting on a page (ARCHITECTURE §4.4). It is
// default-deny: an act it does not know is refused, and a click it does not allow goes to the person.
import { isAbsolute, join, relative, sep } from "node:path";
import { holdsBankNumber } from "./bank-number.ts";
import { alsoSends, onlyTakesFile } from "./files.ts";
import { keptOff } from "./managed.ts";
import { needsMeaning } from "./meaning.ts";
import { nameOnId } from "./name-as-on.ts";
import { holdsOdd, isPersonsField, lessTheId, oddOnAButton, oddOnAnAnswer } from "./odd.ts";
import { namesSending } from "./sends.ts";
import { onConfirmedSite } from "./site.ts";
import { doesMore, namesStep } from "./steps.ts";

/** What the page says about the element an act names, from the snapshot and the page itself. */
export interface Element {
  readonly role: string;
  /** The accessible name, which a playbook lists a button by. */
  readonly name: string;
  readonly tag: string;
  /** The `type` attribute, when the element has one. */
  readonly type?: string;
  /** The `autocomplete` attribute, when the element has one. */
  readonly autocomplete?: string;
  /** The names of the groups the read shows around it, outermost first. */
  readonly groups?: readonly string[];
  /** The `placeholder` attribute, when the element has one. */
  readonly placeholder?: string;
  readonly inForm: boolean;
  /** A read of the document found it the person's, as a password field they then show as text. */
  readonly persons?: boolean;
  /** Whether the read shows it under a list box, a combobox or an option. */
  readonly inList?: boolean;
  /** Whether it shows an answer that is on or off, as Yes beside No does (answer.ts). */
  readonly showsAnswer?: boolean;
  /** Whether its own marks say that it opens a list box, as a button that holds an answer does. */
  readonly opensList?: boolean;
  /**
   * For a button that is all its heading holds: whether its own marks say that it opens a part that
   * is closed now, and every word the page writes on it, also those a label hides (opens-list.ts).
   */
  readonly heads?: { readonly closed: boolean; readonly words: readonly string[] };
  /**
   * Whether Playwright puts a fill, a choice, a tick or an upload on it into another element, as a
   * fill on a label goes to its control, or cannot be followed on the page.
   */
  readonly actsElsewhere?: boolean;
  /** The native list in whose label it stands, when it stands in no other (lists-label.ts). */
  readonly over?: Element;
  /** The words the page wrote for it and its groups, or `unread` when the page kept them back. */
  readonly written?: readonly string[] | "unread";
  /**
   * The words beside a field, or a button that opens a list, whose own name they do not hold, or
   * before an answer's button.
   */
  readonly beside?: string;
  /** The words over the group of a field that names only a part, as "Number", which name an ID. */
  readonly under?: string;
  /** The words inside a list with no name, which may be its name. */
  readonly inside?: readonly string[];
  /**
   * Whether the page hides it and draws it on a label or an opener (labelled.ts), which gives it
   * its name. Everything else here is read of the hidden control itself.
   */
  readonly hidden?: boolean;
  /** The words a person sees on each part the page draws for it, or over a choice it shows. */
  readonly drawn?: readonly string[];
  /** All the page wrote beside a hidden choice with no label, also by a style sheet. */
  readonly styled?: readonly string[];
  /** The words of what the page draws in the very place of a file field it shows. */
  readonly drawnAt?: readonly string[];
}

/** The part of a playbook the guard reads (ATS_PLAYBOOKS.md). */
export interface GuardPlaybook {
  readonly status: "draft" | "tested";
  readonly allowedButtons: readonly string[];
  /** The recorded requests that submit an application, which layer 3 holds. */
  readonly submitRequests: readonly string[];
  readonly multiStep: boolean;
}

export interface ActContext {
  /** The address of the page the tab shows, or of the frame that holds the element. */
  readonly page: string;
  /** The addresses of the site cards the person confirmed for this application (site.ts). */
  readonly confirmedSites: readonly string[];
  readonly playbook: GuardPlaybook | undefined;
  /** The application's own folder, the one place a file may be uploaded from, less `downloads`. */
  readonly applicationFolder: string;
  /** Whether the page tells its site things over a socket, which no hold of layer 3 can stop. */
  readonly bySocket?: boolean;
}

/** An act on a field, with what the agent says the field asks, in English, where it says it. */
interface OnField {
  readonly ref: string;
  readonly means?: string;
}

export type Act =
  | ({ readonly kind: "type"; readonly text: string } & OnField)
  | ({ readonly kind: "select"; readonly option: string } & OnField)
  | ({ readonly kind: "check"; readonly checked: boolean } & OnField)
  /** Puts a file in a file field, or in the one its page opens for a button that takes a file. */
  | { readonly kind: "upload"; readonly ref: string; readonly path: string }
  | { readonly kind: "scroll"; readonly direction: "up" | "down" }
  | { readonly kind: "click"; readonly ref: string }
  | ({ readonly kind: "press"; readonly key: string } & OnField);

export type ActRefusal =
  | "unknown_element"
  | "not_a_field"
  | "not_a_choice"
  | "not_a_file_field"
  /** The page opened no one file field of its own for the button's press, or no press can be held. */
  | "no_file_field"
  | "outside_application_folder"
  | "in_downloads"
  | "line_break_in_field"
  /** The list is one the page draws itself, not a <select>, which only clicks choose in. */
  | "drawn_list"
  /** A click on a button that shows an answer, which a second one could clear. A tick keeps it. */
  | "answer_button"
  /** A click on a button that opens a list, in which a choice works. No press opens the list. */
  | "list_button"
  /**
   * A heading's button that does not say that its part is closed, as "Edit" does not, one that holds
   * another control, or a part of the person's own data. None is pressed.
   */
  | "part_stays_closed"
  /** The key neither moves between fields nor can press a button, such as Backspace or a letter. */
  | "not_a_moving_key"
  /** A field only the person fills: a government ID, a date of birth, bank details or a password. */
  | "sensitive_field"
  /** The text or the option holds an IBAN or a card number, which only the person gives. */
  | "bank_number"
  /**
   * The field's words are not plainly English or Arabic, and the act does not say in plain English
   * what it asks.
   */
  | "needs_meaning"
  /**
   * Playwright would put the act into another element than the one the read named, as typing into
   * a box drawn inside a label goes into the label's field.
   */
  | "acts_elsewhere"
  /**
   * A key on an element other than a field, a list or a box the page builds in, or on one that does
   * not hold the focus, which would pass the key to another element.
   */
  | "not_focusable"
  /** An organisation keeps the agent off the site of the page or of the frame (managed.ts). */
  | "managed_site";

export type ActDecision =
  | { readonly verdict: "allow" }
  | { readonly verdict: "refuse"; readonly reason: ActRefusal }
  /** The tab goes to the person, with the reason of ARCHITECTURE §4.3. */
  | { readonly verdict: "handoff"; readonly reason: "button_needs_human" | "site_not_confirmed" };

const ALLOW: ActDecision = { verdict: "allow" };
const refuse = (reason: ActRefusal): ActDecision => ({ verdict: "refuse", reason });
const NEEDS_HUMAN: ActDecision = { verdict: "handoff", reason: "button_needs_human" };

const FIELD_ROLES = new Set(["textbox", "searchbox", "spinbutton", "combobox"]);
/** Whether `element` is the browser's own slider, which takes a number as a field takes text. */
export const slides = (element: Element): boolean =>
  tagOf(element) === "input" && typeOf(element) === "range";
const CHOICE_ROLES = new Set([
  "combobox",
  "listbox",
  "option",
  "radio",
  "checkbox",
  "switch",
  "menuitemradio",
  "menuitemcheckbox",
]);
// Keys that move between fields and options. Enter and Space can press a button, so they are not.
const MOVING_KEYS = new Set([
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "Escape",
]);
// The names Playwright gives Enter and Space, which press a button.
const BUTTON_KEYS = new Set(["Enter", "NumpadEnter", "\n", "\r", " ", "Space"]);

/**
 * Whether the key `key`, as Playwright names it, such as "Shift+Enter", can press a button: Enter
 * or Space, or any key with Alt, Control or Meta, since an access key clicks (council on #115).
 */
function pressesButton(key: string): boolean {
  // "+" alone is the plus key, and "Alt++" is Alt with it.
  const parts =
    key.length > 1 && key.endsWith("+") ? [...key.slice(0, -2).split("+"), "+"] : key.split("+");
  const main = key === "+" ? "+" : parts.at(-1);
  const held = key === "+" ? [] : parts.slice(0, -1);
  return (main !== undefined && BUTTON_KEYS.has(main)) || held.some((part) => part !== "Shift");
}

/** A key the agent may press: one that moves, or none, or the person's when it can press a button. */
function decideKey(key: string): ActDecision | undefined {
  if (MOVING_KEYS.has(key)) return undefined;
  return pressesButton(key) ? NEEDS_HUMAN : refuse("not_a_moving_key");
}

// A key goes where the focus is. Only a field, a list or a box the page builds in holds it itself:
// a frame, a body, a shadow host or a line of text can pass it to a field the read does not show.
const KEY_TAGS = new Set(["input", "select", "textarea"]);

// HTML reads a tag and its `type` without regard to case, and so does the guard.
const tagOf = (element: Element): string => element.tag.toLowerCase();
const typeOf = (element: Element): string | undefined => element.type?.toLowerCase();

/** Layer 2: a control that submits its form when pressed. */
export function submitsForm(element: Element): boolean {
  const type = typeOf(element);
  if (tagOf(element) === "input") return type === "submit" || type === "image";
  if (tagOf(element) !== "button") return false;
  if (type === "submit") return true;
  // A button with no type, or one HTML does not know, submits the form it is in.
  return type !== "button" && type !== "reset" && element.inForm;
}

/** Whether only the browser's own press reaches `element`: a button of any type but "button". */
export const pressedByBrowser = (element: Element): boolean =>
  submitsForm(element) || (tagOf(element) === "button" && typeOf(element) !== "button");

/** An element pressing does something with: a button, a link, or an input that acts as one. */
function pressable(element: Element): boolean {
  const tag = tagOf(element);
  if (tag === "button" || tag === "a") return true;
  return tag === "input" && ["submit", "image", "button", "reset"].includes(typeOf(element) ?? "");
}

// Tags that navigate, forward clicks, or embed another document, never clicked even with role=button.
const BLOCKED_CLICK_TAGS = new Set(["a", "area", "label", "iframe", "object", "embed"]);
const ANSWER_ROLES = new Set(["button", "checkbox", "radio", "switch"]);

/**
 * Whether `element` is a button that answers a question, as Yes and No do: the page says it is on
 * or off, its name says nothing of sending, and a press sends no form and follows no link. It needs
 * no playbook, as a box needs none.
 */
export function answerButton(element: Element): boolean {
  const tag = tagOf(element);
  if (element.showsAnswer !== true || !ANSWER_ROLES.has(element.role)) return false;
  // A read leaves out a name past 900 characters, so one that shows none may say "Submit".
  if (element.role === "button" && element.name === "") return false;
  const names = element.name === "" ? element.written : [element.name];
  if (names === "unread" || names?.some((name) => namesSending(name, element.role))) return false;
  if (tag === "button" || tag === "input") return typeOf(element) === "button";
  return element.role === "button" && !BLOCKED_CLICK_TAGS.has(tag);
}

/**
 * Whether `element` is a button that opens a list box, by the page's own marks, so the agent may
 * choose in that list. The button itself is never pressed: ArrowDown opens the list, and only a
 * checked option of it is. One that sends its form or follows a link stays the person's.
 */
export function listButton(element: Element): boolean {
  const tag = tagOf(element);
  if (element.opensList !== true || element.role !== "button") return false;
  if (tag === "button" || tag === "input") return typeOf(element) === "button";
  return !BLOCKED_CLICK_TAGS.has(tag);
}

/**
 * Whether `element` is all that its heading holds, sends no form and follows no link by itself, and
 * has no word that says that it does more.
 */
function headsPart(element: Element): boolean {
  const { name, heads, role } = element;
  const [tag, type] = [tagOf(element), typeOf(element)];
  if (heads === undefined || role !== "button") return false;
  if (tag === "button" || tag === "input" ? type !== "button" : BLOCKED_CLICK_TAGS.has(tag))
    return false;
  // The browser opens a summary's part itself, and a plain click event opens none.
  return tag !== "summary" && ![name, ...heads.words].some(doesMore);
}

/**
 * Whether the agent may press `element` as the heading of a closed part, with no playbook. The
 * heading is the proof: no button that sends, answers or deletes is all its heading holds. A page can
 * still do anything then, so what it sends waits for the person, as after a press on Next. A step's
 * button is pressed as one, and a read leaves out a name past 900 characters.
 */
export const closedPart = (element: Element): boolean =>
  element.heads?.closed === true && element.name !== "" && !goesOn(element) && headsPart(element);

// A line break, typed key by key into a one-line field, presses Enter and can submit its form.
const LINE_BREAK = /[\n\r\u2028\u2029]/;

// The roles of a list and its options, which a page that draws its own list gives its parts.
const LIST_ROLES = new Set(["combobox", "listbox", "option"]);

/** Whether `element` is a list the page draws itself, or one of its options, and not a <select>. */
function drawnList(element: Element): boolean {
  const tag = tagOf(element);
  return LIST_ROLES.has(element.role) && tag !== "select" && tag !== "option";
}

/** Whether `element` is a list or an option of one, or the read or the page shows it in a list. */
function inAList(element: Element): boolean {
  return LIST_ROLES.has(element.role) || element.inList === true;
}

/**
 * Whether `element` is a button that says it takes a file and does nothing else, so an upload may
 * press it for the file field its page then opens, as the owner chose on 2026-12-29. One that sends
 * its form or follows a link stays the person's, and so does a click on any of them. What the press
 * makes the page send waits for the person.
 */
export function fileButton(element: Element): boolean {
  const [tag, type] = [tagOf(element), typeOf(element)];
  if (element.role !== "button" || element.hidden === true || inAList(element)) return false;
  if (element.actsElsewhere === true || BLOCKED_CLICK_TAGS.has(tag)) return false;
  if (submitsForm(element) || type === "reset" || (tag === "input" && type !== "button"))
    return false;
  return onlyTakesFile(element.name) && !holdsOdd(element.name);
}

/** Whether the agent takes `act` by pressing `element`, once the guard allows it. */
export const pressesIt = (act: Act, element: Element): boolean =>
  act.kind === "click" ||
  (act.kind === "check" && answerButton(element)) ||
  (act.kind === "upload" && fileButton(element));

/**
 * Whether the agent may press `element` by its name alone, as Next is on any form (steps.ts). What
 * its page then sends waits for the person, so a button that says Next and submits sends nothing.
 */
const goesOn = (element: Element): boolean => element.role === "button" && namesStep(element.name);

/** Whether the guard lets a choice in the list `element` opens, once the agent says what it asks. */
function takesChoice(element: Element, context: ActContext): boolean {
  if (!listButton(element)) return false;
  const choice = decideOnElement({ kind: "select", ref: "", option: "" }, element, context);
  return choice.verdict === "refuse"
    ? choice.reason === "needs_meaning"
    : choice.verdict === "allow";
}

/** Layers 1, 2 and 6 for a click. */
function decideClick(element: Element, context: ActContext): ActDecision {
  const tag = tagOf(element);
  const { playbook } = context;
  const listed =
    drawnList(element) || (element.inList === true && tag !== "select" && tag !== "option");
  const step = goesOn(element);
  const multiStepAdvance =
    playbook?.status === "tested" && playbook.multiStep && playbook.submitRequests.length > 0;
  // A submit control hands over immediately, even inside a custom list, unless it goes a step on.
  if (submitsForm(element) && (!(step || multiStepAdvance) || listed)) return NEEDS_HUMAN;
  // Refused as choosing in it is, so the tab stays the agent's, as the owner chose on 2026-12-04.
  if (listed) return refuse("drawn_list");
  if (answerButton(element)) return refuse("answer_button");
  const part = closedPart(element);
  if (!step && !part) {
    if (playbook?.status !== "tested" || !playbook.allowedButtons.includes(element.name)) {
      // A choice needs no press, so the tab stays the agent's where one works.
      if (takesChoice(element, context)) return refuse("list_button");
      // No read tells the agent which heading's button opens a closed part, so this one costs no tab.
      return headsPart(element) ? refuse("part_stays_closed") : NEEDS_HUMAN;
    }
    // Multi-step advance buttons require layer 3 request holds behind them (ATS_PLAYBOOKS.md).
    if (playbook.multiStep && playbook.submitRequests.length === 0) return NEEDS_HUMAN;
  }
  const type = typeOf(element);
  if (
    context.bySocket === true ||
    element.role !== "button" ||
    BLOCKED_CLICK_TAGS.has(tag) ||
    (tag === "input" && type !== "button" && type !== "submit" && type !== "image") ||
    (tag === "button" && type === "reset")
  )
    return NEEDS_HUMAN;
  const words = [element.name, ...(element.heads?.words ?? [])];
  const theirs = words.some((name) => isPersonsField({ ...element, name }) || oddOnAButton(name));
  if (element.persons === true || theirs)
    return refuse(part ? "part_stays_closed" : "sensitive_field");
  if (element.actsElsewhere === true) return refuse(part ? "part_stays_closed" : "acts_elsewhere");
  return onConfirmedSite(context.page, context.confirmedSites) ? ALLOW : NOT_CONFIRMED;
}

/** The caller passes both as real paths, with every link resolved, so a link cannot lead out. */
function insideFolder(path: string, folder: string): boolean {
  if (!isAbsolute(path)) return false;
  const inside = relative(folder, path);
  return inside !== "" && !isAbsolute(inside) && inside.split(sep)[0] !== "..";
}

/**
 * Whether what a person sees for a choice the page hides or draws over says that it sends, as a
 * button to them does, or may say it in odd characters. One the page shows as it is has a box
 * beside such words.
 */
const looksSending = ({ role, name, hidden, drawn, styled }: Element): boolean =>
  (hidden === true || drawn !== undefined) &&
  ([name, ...(drawn ?? []), ...(styled ?? [])].some((words) => namesSending(words, role)) ||
    (drawn ?? []).some(holdsOdd));

const NOT_CONFIRMED: ActDecision = { verdict: "handoff", reason: "site_not_confirmed" };

/** Layer 1 for an act that changes a field, before layer 6 asks where its data goes. */
function fieldRefusal(
  act: Exclude<Act, { kind: "scroll" | "click" | "press" }>,
  element: Element,
): ActDecision | undefined {
  if (act.kind === "type") {
    const takes = FIELD_ROLES.has(element.role) || (element.role === "slider" && slides(element));
    if (!takes || pressable(element)) return refuse("not_a_field");
    return tagOf(element) !== "textarea" && LINE_BREAK.test(act.text)
      ? refuse("line_break_in_field")
      : undefined;
  }
  if (act.kind === "upload") {
    // A button's name may be one thing, and the words the person reads there another.
    if (fileButton(element))
      return (element.drawnAt ?? []).some(
        (words) => alsoSends(words) || namesSending(words, "button"),
      )
        ? refuse("not_a_file_field")
        : undefined;
    const takes = tagOf(element) === "input" && typeOf(element) === "file";
    // The name of a hidden one starts with its question, which tells nothing of its button.
    const named = element.hidden === true ? (element.drawn ?? [element.name]) : [];
    const sends = [...named, ...(element.drawnAt ?? [])].some(alsoSends);
    return takes && !sends ? undefined : refuse("not_a_file_field");
  }
  const answers =
    (act.kind === "check" && answerButton(element)) ||
    (act.kind === "select" && listButton(element));
  if (!answers && (!CHOICE_ROLES.has(element.role) || pressable(element)))
    return refuse("not_a_choice");
  if (looksSending(element)) return refuse("not_a_choice");
  if (act.kind === "select" && tagOf(element) !== "select" && LINE_BREAK.test(act.option))
    return refuse("line_break_in_field");
  // A tick is a click, so one in a list the page draws chooses in it.
  return act.kind === "check" && inAList(element) ? refuse("drawn_list") : undefined;
}

/**
 * Whether only the person fills `element`, for an act and for a read alike. A hidden one goes by the
 * words of what the page draws for it, so the words the page gave the control itself are read as
 * its name too.
 */
export function onlyTheirs(element: Element): boolean {
  if (element.persons === true || isPersonsField(element)) return true;
  // The page copies what is picked here into the list it was drawn over.
  if (element.over !== undefined && onlyTheirs(element.over)) return true;
  if (element.role === "button" && answerButton(element) && oddOnAnAnswer(element.name))
    return true;
  const { hidden, written } = element;
  if (hidden !== true || written === undefined || written === "unread") return false;
  return written.some((name) => isPersonsField({ ...element, name }));
}

/**
 * Whether `means`, what the agent says `field` asks, names a field only the person fills. It is read
 * as the field's own name and as its question, so it can only add a refusal. Where the field's own
 * words ask for a name as on an ID, `means` may say so too, and asks for the name alone as well.
 */
function meansTheirs(field: Element, means: string | undefined): boolean {
  if (means === undefined) return false;
  const read = lessTheId(field);
  const question = (read === field ? undefined : nameOnId(means)) ?? means;
  return (
    onlyTheirs({ ...read, name: means }) ||
    onlyTheirs({ ...field, groups: [...(field.groups ?? []), question] })
  );
}

/** The words `act` puts in a field, or nothing when it puts in none. A tick gives its choice's name. */
function wordsPut(act: Act, { name }: Element): string {
  if (act.kind === "type") return act.text;
  if (act.kind === "check") return act.checked ? name : "";
  return act.kind === "select" ? act.option : "";
}

/**
 * Why an option the agent named is the person's to choose, or nothing when it is not: one of the
 * `words` it goes by, its label and its value among them, holds an IBAN or a card number. The page
 * sends the value, and the agent may name the option by its label.
 */
export const optionRefused = (words: readonly string[]): "bank_number" | undefined =>
  words.some(holdsBankNumber) ? "bank_number" : undefined;

/**
 * Whether `act` chooses in a drawn list that stands in the label of a native one, as a page leaves it
 * that draws its lists anew. Such a choice only gives it the focus, keys and a press on an option,
 * none of which Playwright passes to the label's control.
 */
const choosesOnLabel = (act: Act, element: Element): boolean =>
  act.kind === "select" && element.role === "combobox" && element.over !== undefined;

function decideOnElement(
  act: Exclude<Act, { kind: "scroll" }>,
  element: Element,
  context: ActContext,
): ActDecision {
  if (act.kind === "click") return decideClick(element, context);
  const holdsKeys = KEY_TAGS.has(tagOf(element)) && element.hidden !== true;
  const refused =
    act.kind === "press"
      ? (decideKey(act.key) ?? (holdsKeys ? undefined : refuse("not_focusable")))
      : fieldRefusal(act, element);
  if (refused !== undefined) return refused;
  // A button that opens a list asks what a drawn list does, so its words are read as one's.
  const field = listButton(element) ? { ...element, role: "combobox", tag: "button" } : element;
  // Refused, not handed over, so the agent fills the rest first and then hands over once. An
  // upload sends a file of the folder and writes none of the agent's words, so its rules suffice,
  // but for a hidden file field, which had no act at all before a read showed it, and for a button.
  const byButton = act.kind === "upload" && fileButton(element);
  const judged = act.kind !== "upload" || element.hidden === true || byButton;
  const means = act.kind === "upload" ? undefined : act.means;
  if (judged && (onlyTheirs(field) || meansTheirs(field, means))) return refuse("sensitive_field");
  if (holdsBankNumber(wordsPut(act, element))) return refuse("bank_number");
  if (act.kind === "upload" && !insideFolder(act.path, context.applicationFolder))
    return refuse("outside_application_folder");
  // A file a page saved there came from the site, not from the person (§4.5).
  if (act.kind === "upload" && insideFolder(act.path, join(context.applicationFolder, "downloads")))
    return refuse("in_downloads");
  // The guard read this element, so an act Playwright would put into another is no act on it. A key
  // goes to the element itself, and only while it holds the focus. A choice in a list the page
  // draws, and not a <select>, is refused as `choose` refuses it, so the agent hears that.
  if (act.kind !== "press" && element.actsElsewhere === true && !choosesOnLabel(act, element))
    return refuse(
      act.kind === "select" && tagOf(element) !== "select" ? "drawn_list" : "acts_elsewhere",
    );
  // Layer 6: what the agent puts in a field goes only to a site the person confirmed. A moving
  // key can change a radio or a number, so it asks too, as the owner chose on 2026-12-02.
  if (!onConfirmedSite(context.page, context.confirmedSites)) return NOT_CONFIRMED;
  // What a page says over a socket once its button is pressed can't be held.
  if (byButton && context.bySocket === true) return refuse("no_file_field");
  // Asked last, so the agent says it only of a field that would take the act.
  return act.kind !== "upload" && needsMeaning(field, means) ? refuse("needs_meaning") : ALLOW;
}

/** Whether the agent may take this act on this element of the page. */
export function decideAct(
  act: Act,
  element: Element | undefined,
  context: ActContext,
): ActDecision {
  if (keptOff(context.page)) return refuse("managed_site");
  if (act.kind === "scroll") return ALLOW;
  if (element === undefined) return refuse("unknown_element");
  return decideOnElement(act, element, context);
}
