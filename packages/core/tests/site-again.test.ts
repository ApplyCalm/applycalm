// The site card asked once more after the person took their yes back in Settings (Next 953).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { statusOf } from "../src/applications.ts";
import { noteClosedPages } from "../src/closed-pages.ts";
import { handOff } from "../src/fill.ts";
import { dueTurn } from "../src/fit.ts";
import { keepMessage } from "../src/messages.ts";
import { readyStands } from "../src/page-waits.ts";
import { append, endRun, revokeConfirmedSite, listConfirmedSites } from "../src/runs.ts";
import { runsOf, startRun, waitingAsk } from "../src/runs.ts";
import { askSiteAgain } from "../src/site-again.ts";
import { approved, atTime, HOST, inStore, iso, MINUTE, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

const READY = { reason: "ready_to_submit" as const, message: "Read it, then submit." };

const takesBack = Effect.gen(function* () {
  for (const { id } of yield* listConfirmedSites) yield* revokeConfirmedSite(id);
});

/** An application whose form stands ready on a site the person took back since. */
async function takenBack(folder: string) {
  const application = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW + MINUTE, handOff(fill, READY));
  await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
  assert.equal(await inStore(folder, askSiteAgain(application)), "confirmed", "the yes stands");
  await inStore(folder, takesBack);
  return { application, fill };
}

const yes = (application: number) => answerCard(application, { domain: HOST, confirmed: true });

void test("a site asked about again names itself so, and the yes leaves a ready form as it was", () =>
  inFolder(async (folder) => {
    const { application } = await takenBack(folder);
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, askSiteAgain(application)), "asked");
    assert.equal((await inStore(folder, waitingAsk(application)))?.ask.again, true);
    assert.equal(await inStore(folder, askSiteAgain(application)), "notNow", "the card waits");
    await atTime(folder, NOW + 3 * MINUTE, yes(application));
    assert.equal(await inStore(folder, statusOf(application)), "ready");
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a form whose page closed with the app waits on the person after the yes, and not as ready", () =>
  inFolder(async (folder) => {
    const { application } = await takenBack(folder);
    await inStore(folder, noteClosedPages);
    await atTime(folder, NOW + 2 * MINUTE, askSiteAgain(application));
    await atTime(folder, NOW + 3 * MINUTE, yes(application));
    assert.equal(await inStore(folder, statusOf(application)), "needs_you");
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a form of a site that was a portal's card is asked about as any other", () =>
  inFolder(async (folder) => {
    const { application, fill } = await takenBack(folder);
    const card = { kind: "site" as const, address: `https://${HOST}/form`, domain: HOST };
    const marks = { board: true, portal: true, onBoard: true } as const;
    await inStore(
      folder,
      append(fill, [
        { ...card, ...marks, at: iso(NOW + MINUTE) },
        { kind: "siteAnswer", confirmed: true, at: iso(NOW + MINUTE) },
        { kind: "handoff", ...READY, at: iso(NOW + MINUTE) },
      ]),
    );
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, askSiteAgain(application)), "asked");
    const ask = (await inStore(folder, waitingAsk(application)))?.ask;
    assert.deepEqual([ask?.portal, ask?.onBoard, ask?.board], [undefined, undefined, true]);
    await atTime(folder, NOW + 3 * MINUTE, yes(application));
    assert.equal(readyStands(await inStore(folder, runsOf(application))), true);
    assert.equal(await inStore(folder, statusOf(application)), "ready");
  }));

void test("a yes asked for again leaves a fill that is due to the person's press", () =>
  inFolder(async (folder) => {
    const { application } = await takenBack(folder);
    await atTime(folder, NOW + MINUTE, keepMessage(application, "Is my phone number in?"));
    await atTime(folder, NOW + 2 * MINUTE, askSiteAgain(application));
    await atTime(folder, NOW + 3 * MINUTE, yes(application));
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.notEqual(await inStore(folder, statusOf(application)), "in_progress");
  }));

void test("a no to it leaves the form ready no more", () =>
  inFolder(async (folder) => {
    const { application } = await takenBack(folder);
    await atTime(folder, NOW + 2 * MINUTE, askSiteAgain(application));
    await atTime(
      folder,
      NOW + 3 * MINUTE,
      answerCard(application, { domain: HOST, confirmed: false }),
    );
    assert.equal(readyStands(await inStore(folder, runsOf(application))), false);
  }));
