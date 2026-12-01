// Layers 1, 2, 5 and 6 of the action guard for acting on a page (ARCHITECTURE §4.4). It is
// default-deny: an act it does not know is refused, and a click it does not allow goes to the person.
import { isAbsolute, normalize, sep } from "node:path";
import { isRestricted } from "./restricted.ts";

/** What the page says about the element an act names, from the snapshot and the page itself. */
export interface Element {
  readonly role: string;
  /** The accessible name, which a playbook lists a button by. */
  readonly name: string;
  readonly tag: string;
  /** The `type` attribute, when the element has one. */
  readonly type?: string;
  readonly inForm: boolean;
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
  /** The host of the page the tab shows. */
  readonly host: string;
  /** The hosts the person confirmed as the employer's for this application. */
  readonly confirmedHosts: readonly string[];
  readonly playbook: GuardPlaybook | undefined;
  /** The application's own folder, the one place a file may be uploaded from. */
  readonly applicationFolder: string;
}

export type Act =
  | { readonly kind: "type"; readonly ref: string; readonly text: string }
  | { readonly kind: "select"; readonly ref: string; readonly option: string }
  | { readonly kind: "check"; readonly ref: string; readonly checked: boolean }
  | { readonly kind: "upload"; readonly ref: string; readonly path: string }
  | { readonly kind: "scroll"; readonly direction: "up" | "down" }
  | { readonly kind: "click"; readonly ref: string }
  | { readonly kind: "press"; readonly ref: string; readonly key: string };

export type ActRefusal =
  | "restricted_site"
  | "unknown_element"
  | "not_a_field"
  | "not_a_choice"
  | "not_a_file_field"
  | "outside_application_folder"
  | "line_break_in_field";

export type ActDecision =
  | { readonly verdict: "allow" }
  | { readonly verdict: "refuse"; readonly reason: ActRefusal }
  /** The tab goes to the person, with the reason of ARCHITECTURE §4.3. */
  | { readonly verdict: "handoff"; readonly reason: "button_needs_human" | "site_not_confirmed" };

const ALLOW: ActDecision = { verdict: "allow" };
const refuse = (reason: ActRefusal): ActDecision => ({ verdict: "refuse", reason });
const NEEDS_HUMAN: ActDecision = { verdict: "handoff", reason: "button_needs_human" };

const FIELD_ROLES = new Set(["textbox", "searchbox", "spinbutton", "combobox"]);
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

/** Layer 2: a control that submits its form when pressed. */
function submitsForm(element: Element): boolean {
  if (element.tag === "input") return element.type === "submit" || element.type === "image";
  if (element.tag === "button")
    return element.type === undefined ? element.inForm : element.type === "submit";
  return false;
}

/** An element pressing does something with: a button, a link, or an input that acts as one. */
function pressable(element: Element): boolean {
  if (element.tag === "button" || element.tag === "a") return true;
  return (
    element.tag === "input" && ["submit", "image", "button", "reset"].includes(element.type ?? "")
  );
}

// A line break, typed key by key into a one-line field, presses Enter and can submit its form.
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/** Layers 1 and 2 for a click. */
function decideClick(element: Element, playbook: GuardPlaybook | undefined): ActDecision {
  if (playbook?.status !== "tested" || !playbook.allowedButtons.includes(element.name))
    return NEEDS_HUMAN;
  if (element.role !== "button") return NEEDS_HUMAN;
  if (!submitsForm(element)) return ALLOW;
  // The step-advance button of a multi-step system, with the network hold of layer 3 behind it.
  const held = playbook.multiStep && playbook.submitRequests.length > 0;
  return held ? ALLOW : NEEDS_HUMAN;
}

/** The caller passes both as real paths, with every link resolved, so a link cannot lead out. */
function insideFolder(path: string, folder: string): boolean {
  if (!isAbsolute(path)) return false;
  const root = normalize(folder).replace(/[\\/]+$/, "");
  return normalize(path).startsWith(`${root}${sep}`);
}

const NOT_CONFIRMED: ActDecision = { verdict: "handoff", reason: "site_not_confirmed" };

/** Layer 1 for an act that changes a field, before layer 6 asks where its data goes. */
function fieldRefusal(
  act: Exclude<Act, { kind: "scroll" | "click" | "press" }>,
  element: Element,
): ActDecision | undefined {
  if (act.kind === "type") {
    if (!FIELD_ROLES.has(element.role) || pressable(element)) return refuse("not_a_field");
    return element.tag !== "textarea" && LINE_BREAK.test(act.text)
      ? refuse("line_break_in_field")
      : undefined;
  }
  if (act.kind === "upload")
    return element.tag === "input" && element.type === "file"
      ? undefined
      : refuse("not_a_file_field");
  return CHOICE_ROLES.has(element.role) && !pressable(element) ? undefined : refuse("not_a_choice");
}

function decideOnElement(
  act: Exclude<Act, { kind: "scroll" }>,
  element: Element,
  context: ActContext,
): ActDecision {
  if (act.kind === "press") return MOVING_KEYS.has(act.key) ? ALLOW : NEEDS_HUMAN;
  if (act.kind === "click") return decideClick(element, context.playbook);
  const refused = fieldRefusal(act, element);
  if (refused !== undefined) return refused;
  if (act.kind === "upload" && !insideFolder(act.path, context.applicationFolder))
    return refuse("outside_application_folder");
  // Layer 6: what the agent puts in a field goes only to a host the person confirmed.
  return context.confirmedHosts.includes(context.host) ? ALLOW : NOT_CONFIRMED;
}

/** Whether the agent may take this act on this element of the page. */
export function decideAct(
  act: Act,
  element: Element | undefined,
  context: ActContext,
): ActDecision {
  if (isRestricted(context.host)) return refuse("restricted_site");
  if (act.kind === "scroll") return ALLOW;
  if (element === undefined) return refuse("unknown_element");
  return decideOnElement(act, element, context);
}
