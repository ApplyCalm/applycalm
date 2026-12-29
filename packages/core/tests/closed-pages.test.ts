// A form that waited as ready when the app closed, whose page went with it: what it asks from the
// next start on, and that a status the person chose counts before and after it (Next 888).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { statusOf } from "../src/applications.ts";
import { attentionOf, statusStands } from "../src/attention.ts";
import { noteClosedPages } from "../src/closed-pages.ts";
import { fillAgain, handOff } from "../src/fill.ts";
import { dueTurn } from "../src/fit.ts";
import { endRun, listConfirmedSites, revokeConfirmedSite, runsOf, startRun } from "../src/runs.ts";
import { noteMaybeSent, noteNotArrived } from "../src/sent-forms.ts";
import { moveApplication } from "../src/tracking.ts";
import { approved, atTime, HOST, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const READY = { reason: "ready_to_submit" as const, message: "Read it, then submit." };

/** An application whose form was handed over as ready, by a run that ended a minute later. */
async function handedReady(folder: string) {
  const application = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW, handOff(fill, READY));
  await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
  return application;
}

/** What the application asks of the person, and its status. */
const says = (folder: string, application: number) =>
  inStore(
    folder,
    Effect.gen(function* () {
      const waits = yield* attentionOf(application);
      return [waits?.kind, waits?.gone, yield* statusOf(application)];
    }),
  );
const closes = (folder: string, minute: number) =>
  atTime(folder, NOW + minute * MINUTE, noteClosedPages);

void test("a closed form asks to be filled again, once noted, until the agent fills it", () =>
  inFolder(async (folder) => {
    const application = await handedReady(folder);
    assert.deepEqual(await says(folder, application), ["ready", undefined, "ready"]);
    for (const minute of [2, 3]) await closes(folder, minute);
    assert.deepEqual(await says(folder, application), ["form", "refill", "needs_you"]);
    const events = (await inStore(folder, runsOf(application))).flatMap((run) => run.events);
    const noted = events.filter(({ kind }) => kind === "pageClosed");
    assert.deepEqual(noted, [{ kind: "pageClosed", at: iso(NOW + 2 * MINUTE) }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none", "nothing starts by itself");
    assert.equal(await atTime(folder, NOW + 4 * MINUTE, fillAgain(application)), true);
    assert.deepEqual(await says(folder, application), [undefined, undefined, "in_progress"]);
    const next = await atTime(folder, NOW + 5 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 6 * MINUTE, handOff(next, READY));
    assert.deepEqual(await says(folder, application), ["ready", undefined, "ready"]);
  }));

void test("a status the person chose before the app closed stands after the next start", () =>
  inFolder(async (folder) => {
    for (const status of ["in_progress", "ready"] as const) {
      const application = await handedReady(folder);
      // Back from Applied, as the line of a form that was sent offers.
      await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "applied"));
      await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, status));
      await closes(folder, 4);
      assert.deepEqual(await says(folder, application), [undefined, undefined, status]);
      assert.equal(await inStore(folder, statusStands(application)), true);
      // The card's button still has the agent fill it again.
      assert.equal(await atTime(folder, NOW + 5 * MINUTE, fillAgain(application)), true);
    }
  }));

void test("a status the person chooses after the start ends what the closed form asked", () =>
  inFolder(async (folder) => {
    for (const status of ["in_progress", "needs_you", "ready"] as const) {
      const application = await handedReady(folder);
      await closes(folder, 2);
      await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, status));
      // Needs you is what it shows already, so that choice says nothing new.
      const asks = status === "needs_you" ? ["form", "refill"] : [undefined, undefined];
      assert.deepEqual(await says(folder, application), [...asks, status]);
      await closes(folder, 4);
      assert.deepEqual(await says(folder, application), [...asks, status]);
    }
  }));

void test("a site taken back is confirmed again first, and a form that may be sent is looked into", () =>
  inFolder(async (folder) => {
    const application = await handedReady(folder);
    await closes(folder, 2);
    await inStore(
      folder,
      Effect.gen(function* () {
        for (const { id } of yield* listConfirmedSites) yield* revokeConfirmedSite(id);
      }),
    );
    assert.deepEqual(await says(folder, application), ["form", "site", "needs_you"]);
    const sent = await handedReady(folder);
    await atTime(folder, NOW + 2 * MINUTE, noteMaybeSent(sent, HOST));
    await closes(folder, 3);
    assert.deepEqual(await says(folder, sent), ["form", undefined, "needs_you"]);
    await inStore(folder, noteNotArrived(sent));
    assert.deepEqual(await says(folder, sent), ["form", "refill", "needs_you"]);
  }));

void test("a closed form is noted whatever words the agent left with it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const message = 'Read it, then submit. Note "kind":"pageClosed".';
    await atTime(folder, NOW, handOff(fill, { ...READY, message }));
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    await closes(folder, 2);
    assert.deepEqual(await says(folder, application), ["form", "refill", "needs_you"]);
  }));
