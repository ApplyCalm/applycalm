// What tab-host.ts runs for labelled-cases.e2e.ts: reads and answers each small page of
// labelled-cases.html, which hides a choice or a file field in one odd way.
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementLinesOf } from "@applycalm/browser-engine/elements";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { stillDrawn } from "../../../../packages/browser-engine/src/labelled.ts";
import {
  type Case,
  hiddenOf,
  open,
  type Run,
  scopeOf,
  tickIn,
  toldTo,
} from "./tab-labelled-open.ts";
import { hiddenIn, theirsIn, treeOf, withFormReader } from "./tab-labelled.ts";
import { inPage } from "./tab-press.ts";
import { besideOf, nestedOf, postsOf, unlabelledOf } from "./tab-unlabelled.ts";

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

/**
 * The boxes a read shows of a page that takes no press but on its labels and its second box, which
 * stops taking them just after each of Playwright's own reads. The app can read a page again.
 */
async function shutOf(on: Case) {
  await open(on, "kept-back");
  await inPage(
    on.page,
    `document.body.style.pointerEvents = "none";
    document.body.innerHTML = '<input id="one" type="checkbox"><label for="one">Mornings</label><input id="two" type="checkbox"><label for="two">Evenings</label>';
    for (const each of document.querySelectorAll("label, #two")) each.style.pointerEvents = "auto";`,
  );
  const debuggee = on.page.debugger;
  const send = debuggee.sendCommand.bind(debuggee);
  const takes = (events: "auto" | "none") =>
    inPage(on.page, `document.getElementById("two").style.pointerEvents = "${events}"; null`);
  let shut = false;
  debuggee.sendCommand = async (method, params, session): Promise<unknown> => {
    // The script itself comes in a command of another kind.
    const reads =
      method === "Runtime.callFunctionOn" && /ariaSnapshot/i.test(JSON.stringify(params));
    if (!reads) return send(method, params, session);
    await takes("auto");
    const answer: unknown = await send(method, params, session);
    await takes("none");
    shut = true;
    return answer;
  };
  try {
    const boxes = elementLinesOf(await treeOf(on.reader)).filter(
      ({ seen }) => seen.role === "checkbox",
    );
    return { shut, boxes: boxes.map(({ ref, seen }) => [seen.name, ref?.at(0) === "h"]) };
  } finally {
    debuggee.sendCommand = send;
  }
}

async function groupsOf(on: Case) {
  const hidden = await hiddenOf(on, "groups");
  const tree = await treeOf(on.reader);
  const ticks = [];
  for (const name of ["Year", "Number", "Mornings", "I can drive", "No."])
    ticks.push(await tickIn(on, tree, name));
  return { hidden, theirs: theirsIn(tree), ticks };
}

/**
 * Each choice of a page whose groups have no name, as the read shows it, with whether it has a ref
 * of the search for hidden ones, and what a tick of some answers.
 */
async function askedOf(on: Case) {
  await open(on, "asked");
  const tree = await treeOf(on.reader);
  const lines = elementLinesOf(tree).filter(({ seen }) =>
    ["checkbox", "radio"].includes(seen.role),
  );
  const shown = lines.map(({ index, ref = "" }) => {
    const line = (tree.split("\n")[index] ?? "").trim().replace(/ \[ref=\w+\]/, "");
    return `${line.replace(/^- /, "")}${ref === "" ? " no ref" : ""}`;
  });
  const tick = (name: string) => {
    const ref = lines.find(({ seen }) => seen.name === name)?.ref ?? "";
    return actTab(on.reader, scopeOf(on), { kind: "check", ref, checked: true });
  };
  const ticks = [];
  for (const name of ["February", "April", "A friend", "I agree to the rules", "Employee"])
    ticks.push(await tick(name));
  // The page asks something private of the same choices now.
  await inPage(
    on.page,
    `for (const each of document.querySelectorAll("p"))
      if (each.textContent.startsWith("How")) each.textContent = "Date of birth";`,
  );
  const now = elementLinesOf(await treeOf(on.reader)).find(({ seen }) => seen.name === "A friend");
  return { shown, ticks, asksAnew: now?.ref ?? "no ref" };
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
  const kept: number[] = [];
  let hidden: readonly string[] = [];
  for (let reads = 0; reads < 5; reads += 1) {
    hidden = hiddenIn(await treeOf(on.reader));
    kept.push(on.told.holds.size);
  }
  return { hidden, more: kept.slice(2).map((each, index) => each - (kept[index + 1] ?? 0)) };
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

async function casesOf(on: Case) {
  return {
    private: await privateOf(on),
    groups: await groupsOf(on),
    asked: await askedOf(on),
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
    shut: await shutOf(on),
    unlabelled: await unlabelledOf(on),
    beside: await besideOf(on),
    wordy: await hiddenOf(on, "wordy"),
    nested: await nestedOf(on),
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
  return withFormReader(run.result, (reader, page, forms) =>
    casesOf({ page, reader, run, told: toldTo(page), forms }),
  );
}
