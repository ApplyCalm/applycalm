// A job link's turn that hands the tab over, as at a sign-in, gives it to the person at once: the
// agent reads and opens nothing more in it, Stop still names the turn, and the turn after their
// Hand back takes the tab again (ARCHITECTURE §4.3, PROGRESS Questions 2026-12-22).
import assert from "node:assert/strict";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { fakeHarness, type FakeReply } from "@applycalm/harness-bridge/fake-harness";
import { moveRefusal, readRefusal } from "@applycalm/harness-bridge/tools/browser";
import type { WebContents } from "electron";
import { browserActivityOf } from "../../src/main/browser-activity.ts";
import { jobTurnOf } from "../../src/main/job-next.ts";
import { nextTurnsOf } from "../../src/main/job-run.ts";
import { activityOf } from "../../src/main/job-tools.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { MOVE, outcomeOf, READ, replyPage, runsOnTab } from "./tab-read-after.ts";

// Made-up data only (AGENTS.md, rule 8).
const SIGN_IN = { reason: "login_required", message: "Sign in, then press Hand back." };
const HANDOFF = { name: "ac_handoff", arguments: SIGN_IN };

/** Runs a first turn that hands over at a sign-in, then the turn after the person's Hand back. */
export async function firstTurnHandsOver(
  page: WebContents,
  folder: string,
  local: readonly string[],
) {
  const board = await replyPage(local, "<!doctype html><title>Sign in</title><h1>Sign in</h1>");
  try {
    const workspace = openWorkspace(folder);
    const named = { company: null, roleTitle: null, location: null, sourceUrl: board.address };
    const application = await workspace(addApplication({ ...named, status: "in_progress" }));
    const heard: FakeReply[] = [];
    const during: unknown[] = [];
    const scripts = [[MOVE, HANDOFF, READ, MOVE], [READ]];
    const { runs, readers } = runsOnTab(page, folder, () =>
      fakeHarness(scripts.shift() ?? [], {}, undefined, async (reply) => {
        heard.push(reply);
        const fiber = runs.working.get(application);
        const { turnId, personsTab } = activityOf(runs, application);
        during.push([turnId === fiber?.id, personsTab, browserActivityOf(runs)]);
      }),
    );
    const { next } = nextTurnsOf(runs, oneAtATime());
    const link = board.address;
    const turn = jobTurnOf(next, application, link);
    assert.equal(await next.runTurn({ application, link, turn }), true);
    const agents = [true, false, "reading"];
    const persons = [true, true, "person"];
    assert.deepEqual(during, [agents, persons, persons, persons]);
    const [opened, , read, moved] = heard;
    assert.ok(opened && read && moved);
    assert.equal(outcomeOf(opened), "Sign in");
    assert.equal(outcomeOf(read), readRefusal("persons_tab"));
    assert.equal(outcomeOf(moved), moveRefusal("persons_tab"));
    assert.equal(browserActivityOf(runs), "idle");
    const [run] = await workspace(runsOf(application));
    assert.equal(run?.state, "ended");
    const handed = run.events.find((event) => event.kind === "handoff");
    assert.equal(handed?.kind === "handoff" && handed.site, new URL(link).host);
    // A Stop as that turn ended leaves the control the person's, which would hold back the fill.
    runs.control.set(application, { owner: "person" });
    await next.runTurn({ application, link, turn: jobTurnOf(next, application, link, true) });
    assert.equal(runs.control.get(application)?.owner, "agent");
    const last = heard.at(-1);
    assert.ok(last && outcomeOf(last).includes("Sign in"));
    await (await readers.readerFor(application, page, AbortSignal.abort())).close();
    tabOwners.forgetOwner(application);
  } finally {
    await board.close();
  }
}
