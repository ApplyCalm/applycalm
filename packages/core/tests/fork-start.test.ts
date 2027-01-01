// What a fork starts with where the person fills the form by hand, on a government portal (owner,
// 2026-12-25), and where they set messages aside with "Edit from here".
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { listApplications } from "../src/applications.ts";
import { noteLinked } from "../src/asked-link.ts";
import { shownMessages, toldAfterSite } from "../src/attachments.ts";
import { dueTurn } from "../src/fit.ts";
import { buildHandoverBrief } from "../src/helpers.ts";
import { clearsOf } from "../src/message-clear.ts";
import { markSuggested } from "../src/message-reads.ts";
import { rewindTo } from "../src/message-rewind.ts";
import { keepMessage, takeMessages, toldMessages } from "../src/messages.ts";
import { handOffPortal, keepSiteAnswer } from "../src/portal.ts";
import {
  addRunEvent,
  askSite,
  confirmedHosts,
  endRun,
  listConfirmedSites,
  revokeConfirmedSite,
  runsOf,
  startRun,
} from "../src/runs.ts";
import { waitsForHandBack } from "../src/fill.ts";
import {
  approve,
  atTime,
  fork,
  HOST,
  inStore,
  MINUTE,
  NOW,
  ON_SITE,
  tailored,
  yes,
} from "./family.ts";
import { iso } from "./filling.ts";
import { inFolder } from "./folder.ts";
import { answerCard } from "./site-card.ts";

// Made-up data only (AGENTS.md, rule 8).
const PORTAL = { kind: "site", address: ON_SITE.url, domain: HOST, board: true, portal: true };

/** An application whose fill met a government portal, which its card asks about. */
async function met(folder: string): Promise<number> {
  const id = await tailored(folder);
  const run = await atTime(folder, NOW, startRun(id, "codex"));
  await atTime(folder, NOW, handOffPortal(run, "Sign in with your national account."));
  await atTime(folder, NOW, endRun(run, "ended"));
  return id;
}

/** The site cards and the words on them in the feed `application` started with. */
const siteOf = async (folder: string, application: number) =>
  (await inStore(folder, runsOf(application)))
    .flatMap(({ events }) => events)
    .filter(({ kind }) => kind === "site" || kind === "siteAnswer");

const routes = async (folder: string) =>
  new Map((await inStore(folder, listApplications)).map(({ id, route }) => [id, route]));

void test("a fork of one on a government portal asks about the portal, and never as about a job board", () =>
  inFolder(async (folder) => {
    const made = await fork(folder, await met(folder));
    assert.deepEqual(await siteOf(folder, made), [{ ...PORTAL, at: iso(NOW + MINUTE) }]);
    await atTime(folder, NOW, answerCard(made, { domain: HOST, confirmed: false }));
    await approve(folder, made, [0]);
    assert.equal((await routes(folder)).get(made), "board_only");
    assert.equal(await inStore(folder, dueTurn(made)), "pack");
  }));

void test("a fork of one the person fills by hand is by hand too, until they say it is no portal", () =>
  inFolder(async (folder) => {
    const id = await met(folder);
    await atTime(folder, NOW, answerCard(id, { domain: HOST, confirmed: false }));
    const made = await fork(folder, id);
    const at = iso(NOW + MINUTE);
    const word = { kind: "siteAnswer", confirmed: false, at };
    assert.deepEqual(await siteOf(folder, made), [{ ...PORTAL, at }, word]);
    await approve(folder, made, [0]);
    assert.equal(await inStore(folder, dueTurn(made)), "pack");
    assert.equal(await inStore(folder, waitsForHandBack(made)), false);
    const change = { domain: HOST, asked: at, confirmed: true, change: true as const };
    await atTime(folder, NOW + 2 * MINUTE, keepSiteAnswer(made, change));
    assert.equal((await routes(folder)).get(made), "employer_site");
    // The person asks for a fork's form first, as on any site.
    assert.equal(await inStore(folder, dueTurn(made)), "none");
  }));

void test("a site the person said is no portal is asked about in a fork as any other site", () =>
  inFolder(async (folder) => {
    const id = await met(folder);
    await atTime(folder, NOW, answerCard(id, { domain: HOST, confirmed: true }));
    const made = await fork(folder, id);
    const card = { kind: "site", address: ON_SITE.url, domain: HOST, at: iso(NOW + MINUTE) };
    assert.deepEqual(await siteOf(folder, made), [card]);
    assert.deepEqual(await inStore(folder, confirmedHosts(made)), []);
    await yes(folder, made);
    assert.deepEqual(await inStore(folder, confirmedHosts(made)), [HOST]);
  }));

/** What the fork's own card and its first line say of how the agent came to the job and the site. */
const cameBy = async (folder: string, made: number) => {
  const events = (await inStore(folder, runsOf(made))).flatMap((run) => run.events);
  const [begins] = events;
  const card = events.find((event) => event.kind === "site");
  return [begins?.kind === "forked" && begins.found, card?.kind === "site" && card.linked];
};

for (const linked of [true, false])
  void test(`a fork keeps that ${linked ? "a" : "no"} page led to the site, and that the agent found the job`, () =>
    inFolder(async (folder) => {
      const id = await tailored(folder);
      assert.deepEqual(await cameBy(folder, await fork(folder, id)), [undefined, undefined]);
      const run = await atTime(folder, NOW, startRun(id, "codex"));
      const found = { kind: "step", step: "foundJob", detail: "jobs.example.com/7" } as const;
      await atTime(folder, NOW, addRunEvent(run, found));
      await atTime(folder, NOW, askSite(run, HOST));
      await inStore(folder, noteLinked({ application: id, run }, linked ? [HOST] : []));
      await atTime(folder, NOW, answerCard(id, { domain: HOST, confirmed: true }));
      await atTime(folder, NOW, endRun(run, "ended"));
      const made = await fork(folder, id);
      assert.deepEqual(await cameBy(folder, made), [true, linked]);
      await yes(folder, made);
      await approve(folder, made, [0]);
      assert.deepEqual(
        await cameBy(folder, await fork(folder, made)),
        [true, linked],
        "a fork's too",
      );
    }));

/** What the site card of `made` says of a yes that was taken back, and of a page that led there. */
const siteFacts = async (folder: string, made: number) =>
  (await siteOf(folder, made)).flatMap((event) =>
    event.kind === "site" ? [[event.takenBack, event.linked, event.again]] : [],
  );

void test("a fork says that the yes to its site was taken back, and so does a fork of it", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    assert.deepEqual(await siteFacts(folder, await fork(folder, id)), [
      [undefined, undefined, undefined],
    ]);
    const takesBack = Effect.gen(function* () {
      for (const site of yield* listConfirmedSites) yield* revokeConfirmedSite(site.id);
    });
    await inStore(folder, takesBack);
    const made = await fork(folder, id);
    // Asked anew and not again, as a yes to it starts the work of any other fork.
    assert.deepEqual(await siteFacts(folder, made), [[true, undefined, undefined]]);
    assert.deepEqual(await siteFacts(folder, await fork(folder, made)), [
      [true, undefined, undefined],
    ]);
  }));

void test("a fork of a job an agent suggested is none the person chose either", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const words = await atTime(folder, NOW, keepMessage(id, "Kestrel Maps looks for you."));
    await inStore(folder, markSuggested(words, "inside"));
    assert.deepEqual(await cameBy(folder, await fork(folder, id)), [true, undefined]);
  }));

void test("a fork holds no message, so what the person set aside is neither shown nor told there", () =>
  inFolder(async (folder) => {
    const id = await tailored(folder);
    const text = "Lead with the checkout work at Lumen Atlas.";
    const message = await atTime(folder, NOW, keepMessage(id, text));
    const run = await atTime(folder, NOW, startRun(id, "codex"));
    await atTime(folder, NOW, takeMessages(id));
    await atTime(
      folder,
      NOW,
      addRunEvent(run, { kind: "agent", text: "I lead with Lumen Atlas." }),
    );
    await atTime(folder, NOW, endRun(run, "ended"));
    assert.equal(await atTime(folder, NOW, rewindTo(id, { message, sentAt: iso(NOW) })), true);
    const made = await fork(folder, id);
    await yes(folder, made);
    assert.deepEqual(await inStore(folder, shownMessages(made)), []);
    assert.deepEqual(await inStore(folder, clearsOf(made)), []);
    const none = { messages: [], newMessages: [] };
    assert.deepEqual(await inStore(folder, toldMessages(made)), none);
    const told = JSON.stringify([
      await inStore(folder, toldAfterSite(folder, made)),
      await inStore(folder, buildHandoverBrief(made)),
      await inStore(folder, runsOf(made)),
    ]);
    assert.equal(told.includes("Lumen Atlas"), false);
    // The first one keeps what it set aside, still told to no turn of its own.
    assert.deepEqual(await inStore(folder, toldMessages(id)), none);
    assert.equal((await inStore(folder, shownMessages(id))).length, 1);
  }));
