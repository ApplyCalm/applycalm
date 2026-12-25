// Runs in each frame of a tab before the frame's own scripts, in a world of its own that they cannot
// reach. As the person presses in the frame, it reads it and tells the app, before the frame hears
// the press. It also tells that a form there is about to leave, and nothing of what is in it. It is a
// preload script: it gives the page nothing, stops no press and holds none back.
import { ipcRenderer } from "electron";
import {
  finderOnPage,
  FORM_READ,
  PRESS_SAID,
  type PressedBy,
  type Reads,
  saidOnPage,
  SELECTORS,
} from "./said-page.ts";

// The most nodes one reading looks at, as the readings of the guard do (written.ts).
const MOST_READ = 100_000;

/** Calls what the prototypes of this world hold, which no script of the page can change. */
function readsHere(): Reads {
  const state = { unread: false };
  let budget = MOST_READ;
  const call = (kind: string, name: string, on: unknown, ...args: unknown[]): unknown => {
    if (on === null || on === undefined) return undefined;
    const made: unknown = Reflect.get(globalThis, kind);
    const shape: unknown = typeof made === "function" ? Reflect.get(made, "prototype") : undefined;
    const own =
      typeof shape === "object" && shape !== null
        ? Reflect.getOwnPropertyDescriptor(shape, name)
        : undefined;
    const method: unknown = own?.get ?? own?.value;
    if (typeof method === "function") return Reflect.apply(method, on, args);
    state.unread = true;
    return undefined;
  };
  const listOf = (list: unknown): unknown[] => {
    if (typeof list !== "object" || list === null) return [];
    const length = Number(Reflect.get(list, "length"));
    budget -= length;
    state.unread ||= !(budget >= 0);
    return state.unread ? [] : Array.from({ length }, (_, at): unknown => Reflect.get(list, at));
  };
  return { call, listOf, state };
}

/** How the person pressed, when `event` is a press of theirs that can send a form. */
function pressedBy(event: Event): Exclude<PressedBy, "held"> | undefined {
  // A script can make an event, but none the browser trusts. A key held down is one press.
  if (!event.isTrusted || Reflect.get(event, "repeat") === true) return undefined;
  if (event.type === "pointerdown") return "pointer";
  const key: unknown = Reflect.get(event, "key");
  if (key === "Enter") return "enter";
  return key === " " ? "space" : undefined;
}

/** The browser reads a form's fields as it sends the form, by a press or by a script. */
function tellsForm({ isTrusted }: Event): void {
  if (isTrusted) ipcRenderer.send(FORM_READ, null);
}

/** Hears the forms in `root`, a document or a shadow root, whose events stay inside it. */
const hearsForms = (root: unknown) =>
  call("EventTarget", "addEventListener", root, "formdata", tellsForm, true);

/** Tells which nodes are of this kind, such as an element or a shadow root. */
function isA(kind: "Element" | "ShadowRoot") {
  const made: unknown = Reflect.get(globalThis, kind);
  return (each: unknown) => typeof made === "function" && each instanceof made;
}

function tells(event: Event): void {
  const by = pressedBy(event);
  if (by === undefined) return;
  const path = event.composedPath();
  for (const root of path.filter(isA("ShadowRoot"))) hearsForms(root);
  // Both clocks are read before the page is, so neither that nor a sleep since it loaded counts.
  const at = Date.now() - (performance.now() - event.timeStamp);
  // The page has yet to mark what is under the pointer, so the press says what it lands on.
  const said = saidOnPage(finderOnPage(readsHere()), by, SELECTORS, path.filter(isA("Element")));
  ipcRenderer.send(PRESS_SAID, { at, said });
}

const { call } = readsHere();
for (const kind of ["pointerdown", "keydown"])
  call("EventTarget", "addEventListener", globalThis, kind, tells, true);
hearsForms(globalThis);
