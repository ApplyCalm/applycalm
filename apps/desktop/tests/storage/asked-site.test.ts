// The page a site card asks about, which its button opens for the person to look at first. Only the
// card that waits names one, and neither the app's page nor a phone gives an address of its own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { moveApplication } from "@applycalm/core/tracking";
import { answerSite, askSite, proposeRoute, startRun, waitingAsk } from "@applycalm/core/runs";
import { askedAddress } from "../../src/main/asked-site.ts";
import { withPhones } from "./phone-desk.ts";

const HOST = "jobs.orchard.example";
/** What a host reaches: a public address, or one of the person's own network. */
const onWeb = async () => ["93.184.216.34"];
const atHome = async () => ["192.168.1.1"];
const FORM = `https://${HOST}/garden-planner/apply?from=board`;

void test("a site card opens the page it asks about, until it is answered", () =>
  withPhones(async ({ workspace }) => {
    const application = await workspace(
      addApplication({
        company: "Orchard Lane",
        roleTitle: "Garden planner",
        location: null,
        sourceUrl: `https://${HOST}/garden-planner`,
        status: "in_progress",
      }),
    );
    const run = await workspace(startRun(application, "codex"));
    const evidence = "The posting links here.";
    await workspace(proposeRoute(run, { kind: "employer_site", url: FORM, evidence }));
    await workspace(askSite(run, HOST));
    const waiting = await workspace(waitingAsk(application));
    assert.ok(waiting !== undefined);
    const card = { application: String(application), domain: HOST, asked: waiting.ask.at };
    assert.equal((await askedAddress(workspace, card, onWeb))?.href, FORM);
    assert.equal(await askedAddress(workspace, card, atHome), undefined);
    await workspace(moveApplication(application, "archived"));
    assert.equal(await askedAddress(workspace, card, onWeb), undefined);
    await workspace(moveApplication(application, "in_progress"));
    const other = { ...card, domain: "elsewhere.example" };
    assert.equal(await askedAddress(workspace, other, onWeb), undefined);
    const older = { ...card, asked: "2026-12-01T08:00:00.000Z" };
    assert.equal(await askedAddress(workspace, older, onWeb), undefined);
    assert.equal(await askedAddress(workspace, { ...card, application: "999" }, onWeb), undefined);
    // The person answers while the host is looked up, so the page would open too late.
    const { domain, asked } = card;
    const answered = async () => {
      await workspace(answerSite(application, { domain, asked, confirmed: true }));
      return onWeb();
    };
    assert.equal(await askedAddress(workspace, card, answered), undefined);
    assert.equal(await askedAddress(workspace, card, onWeb), undefined);
  }));
