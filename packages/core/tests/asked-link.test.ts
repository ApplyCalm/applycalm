// What a site card keeps of how its agent came to the address: whether a page it read led there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import { noteLinked } from "../src/asked-link.ts";
import {
  addRunEvent,
  answerSite,
  askSite,
  confirmedHosts,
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

const cards = async (folder: string, application: number) =>
  (await inStore(folder, runsOf(application)))
    .flatMap(({ events }) => events)
    .flatMap((event) => (event.kind === "site" ? [event.linked] : []));

void test("a card keeps whether a page the agent read led to its site", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    assert.deepEqual(await cards(folder, application), [undefined], "not known yet");
    await inStore(folder, noteLinked(run, ["jobs.example.com", HOST]));
    assert.deepEqual(await cards(folder, application), [true]);
  }));

void test("a site no page led to is kept as one, and a later look changes no word of it", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    // A site above or beside the named one is another one.
    await inStore(folder, noteLinked(run, ["workable.example", `${HOST}.other.example`]));
    assert.deepEqual(await cards(folder, application), [false]);
    await inStore(folder, noteLinked(run, [HOST]));
    assert.deepEqual(await cards(folder, application), [false]);
  }));

void test("the page the job's link opened counts, also where it sent the tab on", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    const step = { kind: "step", step: "openedJob", detail: `${HOST}/kestrel-maps` } as const;
    await atTime(folder, NOW, addRunEvent(run, step));
    await inStore(folder, noteLinked(run, []));
    assert.deepEqual(await cards(folder, application), [true]);
  }));

void test("the person's yes still answers the card they saw before that was known", () =>
  inFolder(async (folder) => {
    const { application, run } = await asked(folder);
    await inStore(folder, noteLinked(run, []));
    const card = { domain: HOST, asked: iso(NOW), confirmed: true };
    await atTime(folder, NOW + MINUTE, answerSite(application, card));
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
  }));
