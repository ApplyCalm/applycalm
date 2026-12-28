// What a site card keeps of how its agent came to the address: whether a page it read led there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { noteLinked } from "../src/asked-link.ts";
import {
  addRunEvent,
  answerSite,
  askSite,
  endRun,
  proposeRoute,
  runsOf,
  startRun,
} from "../src/runs.ts";
import { atTime, HOST, inStore, iso, KESTREL, MINUTE, NOW, ON_SITE } from "./filling.ts";
import { inFolder } from "./folder.ts";

/** A run that asked about the form's site at `NOW`. */
async function asked(folder: string) {
  const application = await atTime(folder, NOW, addApplication(KESTREL));
  const run = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, proposeRoute(run, ON_SITE));
  await atTime(folder, NOW, askSite(run, HOST));
  return { application, run };
}

/** The person answers the card asked at `NOW`, and the next run asks about its site once more. */
async function comesBack(
  folder: string,
  { application, run }: Awaited<ReturnType<typeof asked>>,
  confirmed: boolean,
) {
  const answer = { domain: HOST, asked: iso(NOW), confirmed };
  await atTime(folder, NOW, answerSite(application, answer));
  await atTime(folder, NOW, endRun(run, "ended"));
  const next = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
  await atTime(folder, NOW + MINUTE, proposeRoute(next, ON_SITE));
  await atTime(folder, NOW + MINUTE, askSite(next, HOST));
  await inStore(folder, noteLinked({ application, run: next }, []));
}

const cards = async (folder: string, application: number) =>
  (await inStore(folder, runsOf(application)))
    .flatMap(({ events }) => events)
    .flatMap((event) => (event.kind === "site" ? [event.linked] : []));

void test("a card keeps whether a page the agent read led to its site", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    assert.deepEqual(await cards(folder, application), [undefined], "not known yet");
    await inStore(folder, noteLinked({ application, run }, ["jobs.example.com", HOST]));
    assert.deepEqual(await cards(folder, application), [true]);
  }));

void test("a site no page led to is kept as one, and a later look changes no word of it", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    // A site above or beside the named one is another one.
    await inStore(
      folder,
      noteLinked({ application, run }, ["workable.example", `${HOST}.other.example`]),
    );
    assert.deepEqual(await cards(folder, application), [false]);
    await inStore(folder, noteLinked({ application, run }, [HOST]));
    assert.deepEqual(await cards(folder, application), [false]);
  }));

void test("the page the job's link opened counts, also where it sent the tab on", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    const step = { kind: "step", step: "openedJob", detail: `${HOST}/kestrel-maps` } as const;
    await atTime(folder, NOW, addRunEvent(run, step));
    await inStore(folder, noteLinked({ application, run }, []));
    assert.deepEqual(await cards(folder, application), [true]);
  }));

void test("where the job's link opened in an earlier run counts, as after Hand back or a restart", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const first = await atTime(folder, NOW, startRun(application, "codex"));
    const step = { kind: "step", step: "openedJob", detail: `${HOST}/kestrel-maps` } as const;
    await atTime(folder, NOW, addRunEvent(first, step));
    await atTime(folder, NOW, endRun(first, "ended"));
    const run = await atTime(folder, NOW + MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + MINUTE, proposeRoute(run, ON_SITE));
    await atTime(folder, NOW + MINUTE, askSite(run, HOST));
    await inStore(folder, noteLinked({ application, run }, []));
    assert.deepEqual(await cards(folder, application), [true]);
  }));

void test("a site an earlier card of the application was led to stays one a page led to", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    await inStore(folder, noteLinked({ application, run }, [HOST]));
    await comesBack(folder, { application, run }, true);
    assert.deepEqual(await cards(folder, application), [true, true]);
  }));

void test("a card the person said no to leads nowhere, so its site comes back as unlinked", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    await inStore(folder, noteLinked({ application, run }, [HOST]));
    await comesBack(folder, { application, run }, false);
    assert.deepEqual(await cards(folder, application), [true, false]);
  }));

void test("a site is one with and without www and the dot that ends a whole name", () =>
  inFolder(async (folder) => {
    for (const led of [`www.${HOST}`, `${HOST}.`, `WWW.${HOST}.`]) {
      const { application, run } = await asked(folder);
      await inStore(folder, noteLinked({ application, run }, [led]));
      assert.deepEqual(await cards(folder, application), [true], led);
    }
    const { application, run } = await asked(folder);
    const step = { kind: "step", step: "openedJob", detail: `www.${HOST}/jobs/7` } as const;
    await atTime(folder, NOW, addRunEvent(run, step));
    await inStore(folder, noteLinked({ application, run }, []));
    assert.deepEqual(await cards(folder, application), [true]);
  }));
