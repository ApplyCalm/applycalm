// What the tab's reader keeps of the agent's last read, whose text can hold what the person typed,
// once its turn or its page is over: nothing but which fields are the person's. The next turn after
// Hand back reads for itself, and a form held on the page still waits for Send it (Next 939).
import assert from "node:assert/strict";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type HeldForm, holdForm, sendForm } from "@applycalm/browser-engine/held";
import { handedTo, pageEmptied } from "@applycalm/browser-engine/page-owners";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import { Schema } from "effect";
import { BrowserWindow, type WebContents } from "electron";
import { stopTurn } from "../../src/main/job-cleanup.ts";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK } from "../storage/approved-fill.ts";
import { formRequest } from "./tab-held-close.ts";
import { outcomeOf, READ, replyPage, runsOnTab } from "./tab-read-after.ts";

const FORM = `<!doctype html><title>Apply to Orchard Lane</title><h1>Apply</h1>
<label>First name <input id="first"></label>
<label>Passport number <input id="passport" value="X1234567"></label>
<a href="/terms">Terms</a>`;

const Acted = Schema.Struct({ structuredContent: Schema.Struct({ acted: Schema.Literal(true) }) });

type Harness = ReturnType<typeof fakeHarness>;
type Heard = (reply: FakeReply) => Promise<void>;

/** What `reader` still has of the agent's last read, and whether it knows a field of the person's. */
async function keptBy(reader: PageReader) {
  const read = await reader.inRead(async (_tab, seen) => seen.size > 0);
  return { read: read === true, links: reader.links().size, persons: reader.foundPersons() };
}
const READ_KEPT = { read: true, links: 1, persons: true };
const FORGOTTEN = { read: false, links: 0, persons: true };

/** Fills of one application on the form at `address`, each on the harness `harness` gives. */
async function fillsOf(page: WebContents, folder: string, address: string, harness: () => Harness) {
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [address]);
  await page.loadURL(address);
  pageEmptied(page);
  handedTo(page, application);
  const made: PageReader[] = [];
  const { runs, readers } = runsOnTab(page, folder, harness, (reader) => {
    made.push(reader);
    return reader;
  });
  const { next } = nextTurnsOf(runs, oneAtATime());
  const reader = () => made[0] ?? assert.fail("No turn read the tab");
  return {
    runs,
    application,
    reader,
    fill: async () => next.runTurn(await fillingTurn(next, application, LINK)),
    done: async () => {
      await (await readers.readerFor(application)).close();
      tabOwners.forgetOwner(application);
    },
  };
}

type Fills = Awaited<ReturnType<typeof fillsOf>>;

/** A turn that ends by itself, and one the person stops, leave nothing of what they read. */
async function forgottenAtEnd(page: WebContents, folder: string, address: string) {
  for (const way of ["itself", "stopped"] as const) {
    const during: unknown[] = [];
    let ending: Promise<void> | undefined;
    const heard: Heard = async () => {
      during.push(await keptBy(fills.reader()));
      if (way === "stopped") ending = stopTurn(fills.runs, fills.application, "byPerson");
    };
    const harness = () => fakeHarness([READ], { waits: way === "stopped" }, undefined, heard);
    const fills: Fills = await fillsOf(page, join(folder, way), address, harness);
    await fills.fill();
    await ending;
    assert.deepEqual([...during, await keptBy(fills.reader())], [READ_KEPT, FORGOTTEN], way);
    await fills.done();
  }
}

const typing = (ref: unknown, text: string) => ({
  name: "ac_browser_act",
  arguments: { action: { kind: "type", ref, text } },
});
const field = (name: string) => ({ refOf: { role: "textbox", name } });

/**
 * The turn after Hand back names no element of the read before it, and fills once it has read the
 * page itself. The field found the person's before stays theirs.
 */
async function readsAfterHandBack(page: WebContents, folder: string, address: string) {
  const heard: string[] = [];
  const hears: Heard = async (reply) => {
    heard.push(Schema.is(Acted)(reply.reply.result) ? "acted" : outcomeOf(reply));
  };
  const scripts = [
    () => [READ],
    () => {
      const ref = /textbox "First name" \[ref=(e\d+)\]/.exec(heard[0] ?? "")?.[1];
      assert.ok(ref !== undefined, heard[0]);
      return [typing(ref, "Old")];
    },
    () => [READ, typing(field("First name"), "Maya"), typing(field("Passport number"), "Y7654321")],
  ];
  const harness = () => fakeHarness(scripts.shift()?.() ?? [], {}, undefined, hears);
  const fills = await fillsOf(page, folder, address, harness);
  for (const _ of [1, 2, 3]) await fills.fill();
  const shows = `["first", "passport"].map((id) => document.getElementById(id).value)`;
  assert.deepEqual(await page.executeJavaScript(shows), ["Maya", "X1234567"]);
  const [, early = "", , filled = "", refused = ""] = heard;
  assert.match(early, /has not been read/);
  assert.match(filled, /^acted$/);
  assert.match(refused, /only the person fills it/);
  await fills.done();
}

/** A form held as the turn ends outlives what the turn read, and goes as the person sends it. */
async function sentAfterForgotten(page: WebContents, folder: string, address: string) {
  const answers: boolean[] = [];
  const forms: string[] = [];
  const line = {
    takes: () => true,
    held: (form: HeldForm) => {
      forms.push(form.id);
    },
    ended: () => undefined,
  };
  const heard: Heard = async () => {
    holdForm(page, formRequest(-5), ({ cancel }) => answers.push(cancel), line);
  };
  const harness = () => fakeHarness([READ], {}, undefined, heard);
  const fills = await fillsOf(page, folder, address, harness);
  await fills.fill();
  assert.deepEqual(await keptBy(fills.reader()), FORGOTTEN);
  assert.deepEqual(answers, []);
  assert.equal(sendForm(forms[0] ?? ""), true);
  assert.deepEqual(answers, [false]);
  await fills.done();
}

/** A tab that closes while its turn goes on leaves nothing of what was read there. */
async function forgottenAsClosed(address: string) {
  const window = new BrowserWindow({ show: false });
  const { webContents: page } = window;
  const reader = pageReaderFor(page);
  await window.loadURL(address);
  await reader.snapshot();
  const before = reader.links().size;
  const destroyed = once(page, "destroyed");
  window.destroy();
  await destroyed;
  await reader.inTurn(async () => undefined);
  assert.deepEqual([before, reader.links().size], [1, 0]);
  await reader.close();
}

export async function forgetReadOfTab({
  result,
  local,
}: {
  readonly result: string;
  readonly local: readonly string[];
}): Promise<void> {
  const form = await replyPage(local, FORM);
  const folder = dirname(result);
  const { webContents: page } = new BrowserWindow({ show: false });
  try {
    await forgottenAtEnd(page, join(folder, "ends"), form.address);
    await readsAfterHandBack(page, join(folder, "handed-back"), form.address);
    await sentAfterForgotten(page, join(folder, "held"), form.address);
    await forgottenAsClosed(form.address);
  } finally {
    await form.close();
  }
  writeFileSync(result, JSON.stringify("forgotten"));
}
