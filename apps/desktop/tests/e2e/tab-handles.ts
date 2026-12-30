// What tab-host.ts runs for handles.e2e.ts: how many things of the page the app has asked the tab's
// debugger to hold, and has not let go of, once the same step runs again and again.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setImmediate as turn } from "node:timers/promises";
import { asksPassword } from "@applycalm/browser-engine/asks-password";
import { elementsOf } from "@applycalm/browser-engine/elements";
import { outlineOn } from "@applycalm/browser-engine/outline";
import { focusTakes } from "@applycalm/browser-engine/remote-fields";
import { Option, Schema } from "effect";
import type { WebContents } from "electron";
import { phones } from "./tab-phone.ts";
import { actOn, inPage, pressesOf, type Run, type Tab, takeOn } from "./tab-press.ts";

const Held = Schema.Struct({ objectId: Schema.optionalKey(Schema.String) });
const readAnswer = Schema.decodeUnknownOption(
  Schema.Struct({ result: Schema.optionalKey(Held), object: Schema.optionalKey(Held) }),
);
const readReleased = Schema.decodeUnknownOption(Schema.Struct({ objectId: Schema.String }));

const THREW = { exceptionId: 1, text: "The frame went", lineNumber: 0, columnNumber: 0 };

/** What a page does as it is asked something: nothing, or a frame comes and goes, which may take the answer along. */
type Meanwhile = "nothing" | "moves" | "fails" | "fails last";

/** Has the page of `handles` do what `meanwhile` says of each command before it answers. */
function restlessAt({ page, quiet }: Handles, meanwhile: (command: string) => Meanwhile) {
  const { debugger: debuggee } = page;
  const send = debuggee.sendCommand.bind(debuggee);
  let failed = 0;
  debuggee.sendCommand = async (method, params, session) => {
    const does = meanwhile(JSON.stringify(params ?? {}));
    if (does !== "nothing")
      await inPage(
        page,
        `{ const one = document.createElement("iframe"); document.body.append(one); one.remove(); }`,
      );
    if (does.startsWith("fails")) {
      failed += 1;
      if (does === "fails last") await quiet();
      // Playwright asks again after a command that fails, but not after a script that threw.
      return { result: { type: "undefined" }, exceptionDetails: THREW };
    }
    return send(method, params, session);
  };
  return {
    failed: () => failed,
    rests: () => {
      debuggee.sendCommand = send;
    },
  };
}

const QUIET_MS = 100;

/** Counts what `page`'s debugger holds from now, by listening to all it is asked. */
function handlesOf(page: WebContents) {
  const held = new Set<string>();
  let latest = performance.now();
  const { debugger: debuggee } = page;
  const send = debuggee.sendCommand.bind(debuggee);
  debuggee.sendCommand = async (method, params, session) => {
    if (method === "Runtime.releaseObject")
      Option.map(readReleased(params), ({ objectId }) => held.delete(objectId));
    const answer: unknown = await send(method, params, session);
    latest = performance.now();
    for (const { result, object } of Option.toArray(readAnswer(answer)))
      for (const one of [result, object]) if (one?.objectId !== undefined) held.add(one.objectId);
    return answer;
  };
  /** Ends once the page was asked nothing for a while, as nobody waits for what a step lets go of. */
  const quiet = async (): Promise<void> => {
    while (performance.now() - latest < QUIET_MS) await turn();
  };
  return { page, quiet, count: () => held.size };
}

type Handles = ReturnType<typeof handlesOf>;

/** What `step` gave last, and how many more things are held after it ran three times more. */
async function growth({ count, quiet }: Handles, step: () => Promise<unknown>) {
  // The first runs set up the page.
  await step();
  await step();
  await quiet();
  const before = count();
  await step();
  await step();
  const gave = await step();
  await quiet();
  return { more: count() - before, gave };
}

const IN_FRAME = 'document.querySelector("[title=Drawn]").contentDocument';
/** Has the field of the frame ask for `words`. */
const renames = async (page: WebContents, words: string) =>
  inPage(page, `${IN_FRAME}.querySelector("[name=drawn]").ariaLabel = "${words}"; null`);

const COLOUR = { r: 200, g: 66, b: 0 };

/** Ends an outline whose last command fails, and says which listeners it leaves behind. */
async function failedOutline(page: WebContents) {
  const { debugger: debuggee } = page;
  const before = debuggee.listenerCount("detach");
  const outline = outlineOn(page, COLOUR);
  await outline.show({ x: 10, y: 10, width: 40, height: 20 }, 1);
  const send = debuggee.sendCommand.bind(debuggee);
  debuggee.sendCommand = async (method, params, session) => {
    if (method === "Overlay.hideHighlight") throw new Error("It could not be hidden");
    return send(method, params, session);
  };
  const ended = await outline.stop().then(
    () => "stopped",
    (cause: unknown) => (cause instanceof Error ? cause.message : "failed"),
  );
  debuggee.sendCommand = send;
  return { ended, left: debuggee.listenerCount("detach") - before };
}

const LOOKUP = /aria-ref\\?",\\?"body\\?",\\?"(\w+)/;

/** Reads that lose what they found, as the page moves meanwhile, and what each took three times. */
async function lostReads({ reader }: Tab, handles: Handles) {
  const moving = restlessAt(handles, (command) =>
    command.includes("document.title") ? "moves" : "nothing",
  );
  const thrownAway = await growth(handles, () => reader.snapshot());
  moving.rests();
  let asked = 0;
  const losing = restlessAt(handles, (command) => {
    if (!command.includes("=> node.ownerDocument")) return "nothing";
    asked += 1;
    return asked % 2 === 1 ? "fails" : "nothing";
  });
  const { more } = await growth(handles, () => reader.snapshot());
  losing.rests();
  return {
    thrownAway,
    halfRead: { more, lost: losing.failed() > 0, found: asked > losing.failed() },
  };
}

/**
 * A field of the person's that asks for something else, while the read that finds so loses another
 * new field of the page, before it knows of the first or after.
 */
async function lostMark(tab: Tab, handles: Handles, fails: "fails" | "fails last") {
  const { page, reader } = tab;
  let lost = 0;
  const { more } = await growth(handles, async () => {
    await renames(page, "Passport number");
    await actOn(tab, { kind: "type", name: "Passport number" });
    const read = await reader.snapshot();
    const known = new Set(
      [...elementsOf("read" in read ? read.read.tree : "")].map(([ref]) => ref),
    );
    await renames(page, "Town");
    await inPage(
      page,
      `{ const years = ${IN_FRAME}.querySelector("[type=number]"); years.ariaLabel += "."; }`,
    );
    const fresh = new Set<string>();
    const losing = restlessAt(handles, (command) => {
      const [, ref] = LOOKUP.exec(command) ?? [];
      if (ref === undefined || known.has(ref) || fresh.has(ref)) return "nothing";
      return fresh.add(ref).size === 2 ? fails : "nothing";
    });
    await reader.snapshot();
    losing.rests();
    lost += losing.failed();
  });
  return { more, lost };
}

async function handlesLeft(tab: Tab) {
  const { page, reader } = tab;
  await inPage(
    page,
    `${IN_FRAME}.body.insertAdjacentHTML("beforeend", "<input type=password><input type=number aria-label=Years><input type=file aria-label=CV>"); null`,
  );
  await reader.snapshot();
  const handles = handlesOf(page);
  writeFileSync(join(dirname(tab.run.result), "cv.pdf"), "%PDF-1.4\n%%EOF\n");
  const left = {
    password: await growth(handles, () => reader.inRead((read) => asksPassword(read))),
    typed: await growth(handles, () => actOn(tab, { kind: "type", name: "Written name" })),
    file: await growth(handles, () =>
      takeOn(tab, "CV", (ref) => ({ kind: "upload", ref, path: "cv.pdf" })),
    ),
    refused: await growth(handles, () => actOn(tab, { kind: "type", name: "Years" })),
    reused: await growth(handles, async () => {
      await renames(page, "Passport number");
      const answer = await actOn(tab, { kind: "type", name: "Passport number" });
      await renames(page, "Town");
      await reader.snapshot();
      return answer;
    }),
    lostFirst: await lostMark(tab, handles, "fails"),
    lostLast: await lostMark(tab, handles, "fails last"),
  };
  await inPage(page, `${IN_FRAME}.querySelector("[name=drawn]").focus(); null`);
  return {
    ...left,
    ...(await lostReads(tab, handles)),
    focus: await growth(handles, () => focusTakes(page)),
    letter: await growth(handles, () => phones(page, { kind: "text", text: "a" })),
    key: await growth(handles, () => phones(page, { kind: "key", key: "ArrowLeft" })),
    outline: await failedOutline(page),
  };
}

export const handlesOfTab = (run: Run): Promise<void> => pressesOf(run, handlesLeft);
