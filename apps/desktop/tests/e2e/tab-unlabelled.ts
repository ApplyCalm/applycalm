// The part of tab-labelled-cases.ts on boxes a page hides and names by the words beside them alone.
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import { type Case, hiddenOf, open, type Tick, tickIn } from "./tab-labelled-open.ts";
import { theirsIn, treeOf } from "./tab-labelled.ts";
import { inPage } from "./tab-press.ts";

/** Boxes a page hides and draws with words of its own, which no label joins to them. */
export async function unlabelledOf(on: Case) {
  const hidden = await hiddenOf(on, "unlabelled");
  const tree = await treeOf(on.reader);
  const tick = (name: string, checked = true) => tickIn(on, tree, { name, checked });
  const ticks = {
    data: await tick("I agree to how my data is used"),
    again: await tick("I agree to how my data is used"),
    link: await tick("I have read the privacy notice"),
    radio: await tick("مساء"),
    label: await tick("Send me news"),
    off: await tick("Keep my data", false),
  };
  const pressed = await inPage(on.page, "window.pressed.splice(0)");
  const refused = {
    trap: await tick("Leave this one empty"),
    shut: await tick("Not open yet"),
    sends: await tick("Submit application"),
    unpicked: await tick("مساء", false),
  };
  // The same words, now of another element, which may do another thing.
  await inPage(
    on.page,
    `const old = document.getElementById("moved").nextSibling; old.replaceWith(old.cloneNode(true)); undefined`,
  );
  const moved = await tick("I can move");
  const ticked = await inPage(
    on.page,
    '[...document.querySelectorAll("input:checked")].map((one) => one.id)',
  );
  return { hidden, theirs: theirsIn(tree), ticks, pressed, refused, moved, ticked };
}

/** Words beside a box whose press sends the form, which the person then has to send. */
export async function postsOf(on: Case) {
  await open(on, "unlabelled");
  const tree = await treeOf(on.reader);
  const mayDrive = () => {
    if (on.forms.held > 0) throw new PersonsTab();
  };
  return tickIn(on, tree, { name: "Posts the form", mayDrive });
}

/** Runs `then` right after the first word to the browser of `on` that holds `words` was answered. */
function afterTelling({ page }: Case, words: string, then: () => unknown) {
  const debuggee = page.debugger;
  const send = debuggee.sendCommand.bind(debuggee);
  let told = false;
  debuggee.sendCommand = async (method, params, session) => {
    const first = !told && JSON.stringify(params ?? {}).includes(words);
    if (first) told = true;
    const given: unknown = await send(method, params, session);
    if (first) await then();
    return given;
  };
  return () => {
    debuggee.sendCommand = send;
  };
}

/** The boxes of a read whose page draws the words of one anew while it is read. */
async function fadedOf(on: Case) {
  await open(on, "beside");
  const restore = afterTelling(on, "autocomplete: said(input", () =>
    inPage(
      on.page,
      `const old = document.getElementById("fades");
      const drawn = old.cloneNode(true);
      drawn.classList.add("asks");
      old.replaceWith(drawn);
      undefined`,
    ),
  );
  try {
    const tree = await treeOf(on.reader);
    return elementLinesOf(tree).some(({ ref, seen }) => seen.name === "Fades" && ref !== undefined);
  } finally {
    restore();
  }
}

/** A tick whose person takes the tab once its words came into view. */
async function takenOf(on: Case, tree: string) {
  let persons = false;
  const restore = afterTelling(on, "scrollIntoView", () => (persons = true));
  const mayDrive = () => {
    if (persons) throw new PersonsTab();
  };
  try {
    return await tickIn(on, tree, { name: "Is taken", mayDrive });
  } finally {
    restore();
  }
}

/** A tick on a page that asked for a socket, over which it could send with no request to hold. */
async function talksOf(on: Case) {
  await open(on, "beside", "&live");
  const tick = await tickIn(on, await treeOf(on.reader), "Talks");
  return { tick, pressed: await inPage(on.page, "window.pressed") };
}

/** Words beside a box that a style sheet, a label, a key or the page's own script changes. */
export async function besideOf(on: Case) {
  const faded = await fadedOf(on);
  const hidden = await hiddenOf(on, "beside");
  const tree = await treeOf(on.reader);
  const tick = (name: string | Tick) => tickIn(on, tree, name);
  const ticks = {
    slow: await tick("Saves slowly"),
    label: await tick("Names no field"),
    bare: await tick("Has no size"),
    key: await tick("By key"),
    sends: await tick("now"),
    wrapped: await tick("my application"),
    spoken: await tick("soon"),
    group: await tick("In a group"),
    alike: await tick("form"),
    terms: await tick("I read the terms"),
    taken: await takenOf(on, tree),
  };
  // The box has a label now, and the words its read found stay on the page.
  await inPage(
    on.page,
    `const words = document.getElementById("named");
    words.previousSibling.id = "labelled";
    const label = document.createElement("label");
    label.htmlFor = "labelled";
    label.textContent = words.textContent;
    words.after(label);
    undefined`,
  );
  const labelled = await tick("Gets a label");
  // The box and its words stand in another block now, which a style sheet writes on.
  await inPage(
    on.page,
    `const moving = document.getElementById("moves-on");
    const next = document.createElement("div");
    next.className = "turns sends";
    moving.parentElement.after(next);
    next.append(moving.previousSibling, moving);
    undefined`,
  );
  const moved = await tick("Moves on");
  const pressed = await inPage(on.page, "window.pressed");
  return {
    faded,
    hidden,
    theirs: theirsIn(tree),
    ticks,
    labelled,
    moved,
    pressed,
    talks: await talksOf(on),
  };
}

/** The short names of a page with long texts and words deep inside it. */
export const nestedOf = async (on: Case) =>
  (await hiddenOf(on, "nested")).filter((line) => line.length < 40);
