// What tab-host.ts runs for labelled-cases.e2e.ts: reads and answers each small page of
// labelled-cases.html, which hides a choice or a file field in one odd way.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { agentDrives, PersonsTab } from "@applycalm/browser-engine/owner";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow, type WebContents } from "electron";
import { stillDrawn } from "../../../../packages/browser-engine/src/labelled.ts";
import { hiddenIn, inPage, theirsIn, treeOf } from "./tab-labelled.ts";

const SIZE = { width: 1000, height: 800 };

interface Run {
  readonly page: string;
  readonly result: string;
}

interface Case {
  readonly page: WebContents;
  readonly reader: PageReader;
  readonly run: Run;
  readonly told: Told;
  /** How many forms the tab stopped. */
  readonly forms: { held: number };
}

/** What the engine told the browser through the tab's debugger. */
interface Told {
  /** The objects of the page it holds, by their ids. */
  readonly holds: ReadonlySet<string>;
  /** Each time it asked to hear of a file dialog, or no longer to. */
  readonly choosers: readonly unknown[];
  readonly count: () => number;
}

const at = (value: unknown, ...path: readonly string[]): unknown =>
  path.reduce(
    (from: unknown, key) =>
      typeof from === "object" && from !== null ? Reflect.get(from, key) : undefined,
    value,
  );

/** Notes what goes to the debugger of `page`, and passes each command on as it came. */
function toldTo(page: WebContents): Told {
  const holds = new Set<string>();
  const choosers: unknown[] = [];
  let count = 0;
  const debuggee = page.debugger;
  const send = debuggee.sendCommand.bind(debuggee);
  debuggee.sendCommand = async (method, params, session) => {
    count += 1;
    if (method === "Page.setInterceptFileChooserDialog") choosers.push(at(params, "enabled"));
    const given: unknown = await send(method, params, session);
    // Playwright keeps the error of a page's own code until the page goes.
    const failed = at(given, "exceptionDetails") !== undefined;
    const id = failed ? undefined : at(given, "result", "objectId");
    if (typeof id === "string") holds.add(id);
    if (method === "Runtime.releaseObject") holds.delete(String(at(params, "objectId")));
    return given;
  };
  return { holds, choosers, count: () => count };
}

const open = ({ page, reader, run }: Case, name: string, more = "") =>
  navigateTab(page, reader, `${run.page}?case=${name}${more}`, { kind: "job-link" });

/** The hidden controls the page `name` shows, each with its groups. */
async function hiddenOf(on: Case, name: string, more?: string) {
  await open(on, name, more);
  return hiddenIn(await treeOf(on.reader));
}

const scopeOf = ({ run }: Case) => ({
  folder: dirname(run.result),
  confirmedSites: [run.page],
  ended: new AbortController().signal,
});

/** Each file field of the page that says the types it takes, with the line that says them. */
async function typesOf(on: Case) {
  await open(on, "files");
  const lines = (await treeOf(on.reader)).split("\n");
  return lines.flatMap((line, index) => {
    if (!line.includes("- /accept:")) return [];
    const field = /button "[^"]*"/.exec(lines[index - 1] ?? "")?.[0];
    return [`${field}: ${line.trim()}`];
  });
}

/** The choices the page `name` shows: those it hides, and those with no ref. */
async function bothOf(on: Case, name: string) {
  const hidden = await hiddenOf(on, name);
  return { hidden, theirs: theirsIn(await treeOf(on.reader)) };
}

/** The boxes a read shows of a label that is a box itself, over a hidden one. */
async function ownControlOf(on: Case) {
  await open(on, "own-control");
  const boxes = elementLinesOf(await treeOf(on.reader)).filter(
    ({ seen }) => seen.role === "checkbox",
  );
  return boxes.map(({ ref, seen }) => [seen.name, ref?.at(0) === "h"]);
}

interface Tick {
  readonly name: string;
  readonly checked?: boolean;
  readonly mayDrive?: () => void;
  readonly taken?: AbortSignal;
}

/** Ticks the hidden control `name`, by the ref `tree` gives it. */
async function tickIn(on: Case, tree: string, asked: string | Tick) {
  const { name, checked = true, ...hands } = typeof asked === "string" ? { name: asked } : asked;
  const scope = { ...scopeOf(on), ...hands };
  const line = elementLinesOf(tree).find(
    ({ ref, seen }) => seen.name === name && ref?.at(0) === "h",
  );
  return actTab(on.reader, scope, { kind: "check", ref: line?.ref ?? "", checked });
}

async function groupsOf(on: Case) {
  const hidden = await hiddenOf(on, "groups");
  const tree = await treeOf(on.reader);
  const ticks = [];
  for (const name of ["Year", "Number", "Mornings", "I can drive", "No."])
    ticks.push(await tickIn(on, tree, name));
  return { hidden, theirs: theirsIn(tree), ticks };
}

async function privateOf(on: Case) {
  const hidden = await hiddenOf(on, "private");
  const tree = await treeOf(on.reader);
  return { hidden, theirs: theirsIn(tree), tick: await tickIn(on, tree, "February") };
}

/** A page that takes back, after a good read, a method the search for hidden controls needs. */
async function keptBackOf(on: Case, method: string) {
  const before = await hiddenOf(on, "kept-back");
  const tree = await treeOf(on.reader);
  await inPage(on.page, `delete ${method}; undefined`);
  const tick = await tickIn(on, tree, "I can drive");
  return { before, tick, after: hiddenIn(await treeOf(on.reader)) };
}

/** Uploads to each file field the page hides, some of them drawn as a button that also sends. */
async function sendingFilesOf(on: Case) {
  await open(on, "sending-files");
  writeFileSync(join(scopeOf(on).folder, "cv.pdf"), "%PDF-1.4 made-up CV");
  const uploads: [string, unknown][] = [];
  for (const { ref = "", seen } of elementLinesOf(await treeOf(on.reader)))
    if (ref.startsWith("h"))
      uploads.push([
        seen.name,
        await actTab(on.reader, scopeOf(on), { kind: "upload", ref, path: "cv.pdf" }),
      ]);
  return Object.fromEntries(uploads);
}

/** A question, a hidden choice and a field with no name of its own, which the question asks. */
async function partedOf(on: Case) {
  const hidden = await hiddenOf(on, "parted");
  const tree = await treeOf(on.reader);
  const fields = elementLinesOf(tree).filter(({ seen }) => seen.role === "textbox");
  const types = [];
  for (const { ref = "" } of fields)
    types.push(await actTab(on.reader, scopeOf(on), { kind: "type", ref, text: "Mira Haddad" }));
  const shown = fields.map(({ index }) => tree.split("\n")[index]?.replace(/^.*\]: /, ""));
  return { hidden, theirs: theirsIn(tree), shown, types };
}

/** The ref of the first control the page hides in a read of it now. */
async function firstRef(on: Case) {
  const tree = await treeOf(on.reader);
  const [ref = ""] = elementLinesOf(tree).flatMap((line) =>
    line.ref?.at(0) === "h" ? line.ref : [],
  );
  return ref;
}

/** A frame that shows another document of the same controls since the read, and one that went. */
async function movedOf(on: Case) {
  await open(on, "moves");
  const ref = await firstRef(on);
  const drawn = (which: string) => on.reader.inRead((tab) => stillDrawn(tab, which));
  const before = await drawn(ref);
  await inPage(
    on.page,
    `new Promise((done) => {
      const frame = document.querySelector("iframe");
      frame.addEventListener("load", () => done(true), { once: true });
      frame.contentWindow.location.reload();
    })`,
  );
  const moved = await drawn(ref);
  const other = await firstRef(on);
  await inPage(on.page, 'document.querySelector("iframe").remove()');
  return [before, moved, await drawn(other)];
}

/** A page that says more of a hidden choice once it was read, before a tick or the next read. */
async function toldOf(on: Case, script: string) {
  await open(on, "kept-back");
  const tree = await treeOf(on.reader);
  await inPage(on.page, `${script}; undefined`);
  const tick = await tickIn(on, tree, "I can drive");
  return { tick, after: hiddenIn(await treeOf(on.reader)) };
}

/** How many more objects of the page each read keeps, once the first ones have readied it. */
async function handlesOf(on: Case, name: string) {
  await open(on, name);
  const read = () =>
    treeOf(on.reader).then(
      () => on.told.holds.size,
      () => on.told.holds.size,
    );
  const kept: number[] = [];
  for (let reads = 0; reads < 5; reads += 1) kept.push(await read());
  return kept.slice(2).map((each, index) => each - (kept[index + 1] ?? 0));
}

async function manyOf(on: Case) {
  await open(on, "many");
  const reads = [];
  for (const which of ["first", "second"]) {
    const [commands, from] = [on.told.count(), performance.now()];
    const hidden = hiddenIn(await treeOf(on.reader));
    const took = Math.round(performance.now() - from);
    reads.push({ hidden, commands: on.told.count() - commands });
    console.log(`the ${which} read of many: ${took} ms, ${reads.at(-1)?.commands} commands`);
  }
  return reads;
}

/** The person presses in the page while a tick waits for what the page asks for after it. */
async function takesOf(on: Case) {
  await open(on, "takes");
  const tree = await treeOf(on.reader);
  const taken = new AbortController();
  const owner = agentDrives(on.page, () => taken.abort());
  try {
    const press = async () => {
      await once(on.page, "page-title-updated");
      const spot = { x: 500, y: 500, button: "left", clickCount: 1 } as const;
      on.page.sendInputEvent({ type: "mouseDown", ...spot });
      on.page.sendInputEvent({ type: "mouseUp", ...spot });
    };
    const pressed = press();
    const tick = await tickIn(on, tree, {
      name: "I can drive",
      mayDrive: owner.agentMay,
      taken: taken.signal,
    });
    await pressed;
    const next = await tickIn(on, tree, {
      name: "I can swim",
      mayDrive: owner.agentMay,
      taken: taken.signal,
    });
    return { tick, persons: owner.isPersons(), next };
  } finally {
    owner.stop();
  }
}

/** A box whose page asks for a file at once. No dialog of this computer opens, as the tab hears it. */
async function chooserOf(on: Case) {
  await open(on, "chooser");
  const tree = await treeOf(on.reader);
  // Playwright's own word comes after this one, so no dialog opens even when it says none.
  await on.page.debugger.sendCommand("Page.setInterceptFileChooserDialog", { enabled: true });
  const heard: string[] = [];
  const hear = (_event: unknown, method: string) => {
    if (method === "Page.fileChooserOpened") heard.push(method);
  };
  on.page.debugger.on("message", hear);
  const said = on.told.choosers.length;
  const tick = await tickIn(on, tree, "I have a certificate");
  on.page.debugger.off("message", hear);
  return { tick, heard, asked: on.told.choosers.slice(said) };
}

/** Boxes a page hides and draws with words of its own, which no label joins to them. */
async function unlabelledOf(on: Case) {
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
async function postsOf(on: Case) {
  await open(on, "unlabelled");
  const tree = await treeOf(on.reader);
  const mayDrive = () => {
    if (on.forms.held > 0) throw new PersonsTab();
  };
  return tickIn(on, tree, { name: "Posts the form", mayDrive });
}

async function casesOf(on: Case) {
  return {
    private: await privateOf(on),
    groups: await groupsOf(on),
    frame: await hiddenOf(on, "frame"),
    bare: await hiddenOf(on, "bare"),
    sides: [await hiddenOf(on, "sides"), await hiddenOf(on, "sides", "&lang=ar")],
    keptBack: [
      await keptBackOf(on, "HTMLInputElement.prototype.indeterminate"),
      await keptBackOf(on, "Node.prototype.compareDocumentPosition"),
    ],
    files: await hiddenOf(on, "files"),
    fileTypes: await typesOf(on),
    sendingFiles: await sendingFilesOf(on),
    parted: await partedOf(on),
    broken: await bothOf(on, "broken"),
    throws: await bothOf(on, "throws"),
    leftOut: await bothOf(on, "left-out"),
    ownControl: await ownControlOf(on),
    unlabelled: await unlabelledOf(on),
    moved: await movedOf(on),
    renamed: await toldOf(
      on,
      `document.querySelector("input").setAttribute("aria-label", "Date of birth: January")`,
    ),
    regrouped: await toldOf(
      on,
      `const bank = document.createElement("fieldset");
      bank.innerHTML = "<legend>Bank account number</legend>";
      document.body.append(bank);
      bank.append(document.querySelector("label"))`,
    ),
    handles: await handlesOf(on, "handles"),
    many: await manyOf(on),
    takes: await takesOf(on),
    chooser: await chooserOf(on),
    posts: await postsOf(on),
  };
}

export async function labelledCasesOfTab(run: Run): Promise<void> {
  const window = new BrowserWindow({
    show: false,
    ...SIZE,
    webPreferences: { backgroundThrottling: false },
  });
  const forms = { held: 0 };
  const { page, place } = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: { takes: () => true, held: () => (forms.held += 1), ended: () => undefined },
  });
  place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(page);
  try {
    const seen = await casesOf({ page, reader, run, told: toldTo(page), forms });
    writeFileSync(run.result, JSON.stringify(seen));
  } finally {
    await reader.close();
    window.destroy();
  }
}
