// A site card's Yes or No answers the ask that card showed, and no later one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "../src/applications.ts";
import {
  AskChanged,
  answerSite,
  askSite,
  confirmedHosts,
  proposeRoute,
  startRun,
} from "../src/runs.ts";
import { atTime, failure, HOST, inStore, iso, KESTREL, MINUTE, NOW, ON_SITE } from "./filling.ts";
import { inFolder } from "./folder.ts";

void test("a press on an older card of the same host answers no later ask", () =>
  inFolder(async (folder) => {
    const application = await atTime(folder, NOW, addApplication(KESTREL));
    const runId = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, proposeRoute(runId, ON_SITE));
    await atTime(folder, NOW, askSite(runId, HOST));
    const card = { domain: HOST, asked: iso(NOW) };
    await atTime(folder, NOW, answerSite(application, { ...card, confirmed: false }));
    // The agent looks again and asks about another form on the host the person turned down.
    await atTime(
      folder,
      NOW + MINUTE,
      proposeRoute(runId, { ...ON_SITE, url: `${ON_SITE.url}/other` }),
    );
    await atTime(folder, NOW + MINUTE, askSite(runId, HOST));
    const late = answerSite(application, { ...card, confirmed: true });
    assert.ok((await failure(folder, late)) instanceof AskChanged);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), []);
    const now = answerSite(application, {
      domain: HOST,
      asked: iso(NOW + MINUTE),
      confirmed: true,
    });
    await atTime(folder, NOW + MINUTE, now);
    assert.deepEqual(await inStore(folder, confirmedHosts(application)), [HOST]);
  }));
