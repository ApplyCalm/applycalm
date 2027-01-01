// What tab-host.ts runs for tab-recorded.e2e.ts: turns of an agent in recorded.html, whose colour
// says what it shows (recorded-turns.ts). Each case waits until the recorder was given a picture of
// what it must not keep, so an empty recording proves something.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { watchTab } from "@applycalm/browser-engine/pictures";
import type { WebContents } from "electron";
import { fileWriters } from "../../src/main/file-writers.ts";
import { recordedTurn } from "../../src/main/tab-recorder.ts";
import {
  begins,
  colourOf,
  inFrames,
  opens,
  plainTurn,
  readerWith,
  settles,
  turnIn,
  type Watch,
  watchedColours,
} from "./recorded-turns.ts";
import { casesOfTab, pressIn, type Tab } from "./tab-box-steps.ts";
import { inPage, type Run } from "./tab-press.ts";

/** The agent types the name, and looks at the page again. */
async function filled(tab: Tab) {
  const turn = await begins(tab, "name");
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The next step of the same page asks for a password, and the one after for nothing again. */
async function password(tab: Tab) {
  const turn = await begins(tab, "name,password,name");
  await turn.presses("Next");
  await turn.gets("red");
  await turn.read();
  await turn.presses("Next");
  await turn.gets("blue");
  await turn.read();
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The agent goes past a step with the person's date of birth without a read of it. */
async function unread(tab: Tab) {
  const turn = await begins(tab, "name,birth,name");
  await turn.presses("Next");
  await turn.gets("red");
  await turn.presses("Next");
  await turn.gets("blue");
  await turn.read();
  return turn.kept();
}

/** The site shows a step with the date of birth and goes past it by itself, before anything looked. */
async function passedBy(tab: Tab) {
  const turn = await begins(tab, "name,birth,name");
  await inPage(tab.page, "show()");
  await turn.gets("red");
  await inPage(tab.page, "show()");
  await turn.gets("blue");
  await turn.read();
  return turn.kept();
}

const BIRTH = 'theirs.innerHTML = steps.birth[1]; paint("red"); null';
const NO_BIRTH = 'theirs.innerHTML = ""; paint("blue"); null';

/** The site shows the date of birth all the while but as the agent reads the page. */
async function offForTheRead(tab: Tab) {
  const { page, reader } = tab;
  let hides = false;
  const once = async (script: string) => {
    if (hides) await inPage(page, script);
  };
  const shownAgain = inFrames(async (locator, read) => {
    const said = await locator.evaluateAll(read);
    await once(BIRTH);
    return said;
  });
  const turn = await begins(tab, "name", {
    snapshot: async () => {
      await once(NO_BIRTH);
      return reader.snapshot();
    },
    reader: readerWith(reader, shownAgain),
  });
  await inPage(page, BIRTH);
  await turn.gets("red");
  hides = true;
  await turn.read();
  return turn.kept();
}

/** The site asks for the date of birth only while each picture is made, and hides it again. */
async function flashed(tab: Tab, meddles = "null") {
  let flashes = false;
  const flash = async (page: WebContents, script: string) => {
    if (flashes) await inPage(page, script);
  };
  const pictures: Watch = (at, watching) =>
    watchTab(at, {
      ...watching,
      mark: async (page) => {
        const mark = await watching.mark(page);
        await flash(page, BIRTH);
        return mark;
      },
      picture: (picture) => void flash(at, NO_BIRTH).then(() => watching.picture(picture)),
    });
  const turn = await begins(tab, "name", { pictures });
  await inPage(tab.page, meddles);
  flashes = true;
  // Any change has the engine make another picture.
  await inPage(tab.page, 'paint("yellow"); null');
  await turn.gets("red");
  flashes = false;
  await inPage(tab.page, NO_BIRTH);
  await turn.gets("blue");
  await turn.read();
  return turn.kept();
}

/** The same on a site that changed what its own scripts hear changes with. */
const flashedDeaf = (tab: Tab) =>
  flashed(
    tab,
    "MutationObserver.prototype.observe = () => undefined; requestAnimationFrame = () => 0; null",
  );

/** A page moves on from the date of birth before a read, and Chromium shows it a moment longer. */
async function heldLook(tab: Tab) {
  let last: Uint8Array | undefined;
  let holds = false;
  const pictures: Watch = (at, watching) =>
    watchTab(at, {
      ...watching,
      picture: (picture) => {
        if (!holds) last = picture.jpeg;
        watching.picture(holds && last !== undefined ? { ...picture, jpeg: last } : picture);
      },
    });
  const turn = await begins(tab, "name", { pictures });
  await inPage(tab.page, BIRTH);
  await turn.gets("red");
  holds = true;
  await opens(tab, "name");
  await turn.gets("red");
  holds = false;
  await turn.read();
  await turn.gets("blue");
  return turn.kept();
}

/** The page names a field anew while a picture waits, and the agent types into it as it read it. */
async function relabelled(tab: Tab) {
  const turn = await begins(tab, "name");
  await inPage(
    tab.page,
    'document.querySelector("label").firstChild.data = "Full name, as in your papers "; paint("green"); null',
  );
  await turn.gets("green");
  const said = await turn.types("Full name");
  const { failures } = await turn.kept();
  const holds = await inPage(tab.page, 'document.querySelector("label input").value');
  return { refused: "refused" in said ? said.refused : undefined, holds, failures };
}

/** A frame answers nothing more once the agent has read the page, which types all the same. */
async function stuck(tab: Tab) {
  const silent = inFrames(() => new Promise<never>(() => undefined));
  const turn = turnIn(tab, { reader: readerWith(tab.reader, silent) });
  await opens(tab, "name");
  await turn.gets("blue");
  await turn.read();
  const said = await turn.types("Full name");
  return { said: "refused" in said ? said.refused : "typed", ...(await turn.kept()) };
}

/** The person presses Send it on the form a job link's turn left, with that turn still at work. */
async function sent(tab: Tab) {
  const { page, reader, run } = tab;
  const over = new AbortController();
  const seen = watchedColours();
  const plain = plainTurn(tab, over.signal);
  const [folder, application] = [dirname(run.result), 71];
  let unsent = true;
  const files = join(folder, "attachments", String(application));
  const kept = () =>
    existsSync(files) ? readdirSync(files).filter((name) => name.endsWith(".jpg")) : [];
  const failures: string[] = [];
  const browser = recordedTurn(
    { folder, recordsTab: () => 0, cleanupFailed: (error) => failures.push(String(error)) },
    { application, run: 1, ended: over.signal, unsent: () => unsent },
    { page, reader, isPersons: () => false, watch: seen.watch },
    plain,
  );
  await opens(tab, "name");
  await seen.gets("blue");
  await browser.snapshot();
  while (kept().length === 0) await new Promise<void>((done) => setImmediate(done));
  unsent = false;
  // The employer's answer.
  await inPage(page, 'paint("green"); null');
  await Promise.race([seen.gets("green"), seen.leaves]);
  await browser.snapshot();
  await settles(tab);
  const { left } = seen.state;
  // Ends once every picture on its way is written.
  await fileWriters.erase(application, async () => undefined);
  over.abort();
  const colours = kept().map((name) => colourOf(readFileSync(join(files, name))));
  return { kept: [...new Set(colours)], left, failures };
}

/** The site gives the date of birth another name, once a read with recordings off had found it. */
async function renamed(tab: Tab) {
  await opens(tab, "birth");
  await tab.reader.snapshot();
  await inPage(tab.page, 'theirs.querySelector("label").firstChild.data = "Details "; null');
  const turn = turnIn(tab);
  await turn.gets("red");
  await turn.read();
  // Nothing more is made of a page that rests. The field stays on show.
  await inPage(tab.page, 'paint("green"); null');
  await turn.gets("green");
  return turn.kept();
}

/** After a page that asked for a password, another one that asks for nothing. */
async function nextPage(tab: Tab) {
  const turn = await begins(tab, "name,password");
  await turn.presses("Next");
  await turn.gets("red");
  await turn.read();
  await opens(tab, "name");
  await turn.gets("blue");
  await turn.read();
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The person presses in the page while the agent works, and the agent goes on. */
async function pressed(tab: Tab) {
  const turn = await begins(tab, "name");
  await turn.types("Full name");
  await turn.gets("green");
  await pressIn(tab.page);
  await turn.leaves;
  await turn.read();
  const { kept, left, failures } = await turn.kept();
  return { theirs: kept.includes("yellow"), left, failures };
}

/** A turn after one in which the person used the page finds that page still open. */
async function usedBefore(tab: Tab) {
  const before = await begins(tab, "name");
  before.over.abort();
  await pressIn(tab.page);
  const turn = turnIn(tab);
  await turn.gets("yellow");
  await turn.read();
  await turn.types("Full name");
  await turn.gets("green");
  await turn.read();
  return turn.kept();
}

/** The form is in a frame from another site, which goes past the date of birth by itself. */
async function framed(tab: Tab) {
  const { page, run } = tab;
  const turn = await begins(tab, "name");
  const form = new URL(`${run.page}?steps=town,birth,town`);
  form.hostname = "localhost";
  await inPage(
    page,
    `new Promise((loaded) => {
      const frame = document.body.appendChild(document.createElement("iframe"));
      frame.onload = () => loaded(null);
      frame.src = ${JSON.stringify(form.href)};
    })`,
  );
  const [, frame] = page.mainFrame.framesInSubtree;
  if (frame === undefined || frame.processId === page.mainFrame.processId)
    throw new Error("The frame runs with its page");
  await inPage(page, 'paint("green"); null');
  await turn.gets("green");
  await turn.readUntil("green");
  await inPage(frame, "show()");
  await inPage(page, 'paint("yellow"); null');
  await turn.gets("yellow");
  await inPage(frame, "show()");
  await inPage(page, 'paint("white"); null');
  await turn.gets("white");
  await turn.readUntil("white");
  return turn.kept();
}

/** The agent hands the tab over with a step of the form still unread. */
async function handedOver(tab: Tab) {
  const turn = await begins(tab, "name,town");
  await turn.presses("Next");
  await turn.gets("green");
  tab.person = true;
  await turn.read();
  return turn.kept();
}

/** The person turns recordings off in the middle of a turn. */
async function turnedOff(tab: Tab) {
  const turn = await begins(tab, "name,town");
  await turn.presses("Next");
  await turn.gets("green");
  turn.state.on = undefined;
  await turn.read();
  return turn.kept();
}

/** The person turns recordings off and on again, and nothing of the recorder's looked meanwhile. */
async function offAndOn(tab: Tab) {
  const turn = await begins(tab, "name,town");
  await turn.presses("Next");
  await turn.gets("green");
  turn.state.on = 1;
  await turn.read();
  return turn.kept();
}

/** The turn ends, and what was not looked at yet goes. */
async function ended(tab: Tab) {
  const turn = await begins(tab, "name,town");
  await turn.presses("Next");
  await turn.gets("green");
  turn.over.abort();
  await turn.read();
  return turn.kept();
}

export const recordedOfTab = (run: Run): Promise<void> =>
  casesOfTab(run, {
    filled,
    password,
    unread,
    passedBy,
    offForTheRead,
    flashed: (tab) => flashed(tab),
    flashedDeaf,
    heldLook,
    relabelled,
    stuck,
    sent,
    renamed,
    nextPage,
    pressed,
    usedBefore,
    framed,
    handedOver,
    turnedOff,
    offAndOn,
    ended,
  });
