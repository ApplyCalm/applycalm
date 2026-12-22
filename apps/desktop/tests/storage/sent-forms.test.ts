// The application whose tab sent a form: Applied by itself only when the page said it arrived and
// was this application's own (PRD, Journey B step 9).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { SendEnd } from "@applycalm/browser-engine/send-watch";
import { statusOf } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { otherPosting, sentForms } from "../../src/main/sent-forms.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { approvedFill } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const FORM = "https://apply.orchard-lane.example/jobs/4567890/apply";
const SITE = "apply.orchard-lane.example";
const runs = testFolder("sent-forms");

/** Tells the watch that the form of an application ended as `end`, and gives what it kept. */
async function after(end: Partial<SendEnd>, before?: "archived") {
  const folder = mkdtempSync(join(runs, "sent-forms-"));
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [FORM]);
  if (before !== undefined) await workspace(moveApplication(application, before));
  const left: number[] = [];
  const settled = Promise.withResolvers<void>();
  const reading = Promise.withResolvers<unknown>();
  const watch = sentForms({
    // Tells once the watch has read what it asked first, the application's status.
    workspace: (effect) => {
      const read = workspace(effect);
      reading.resolve(read);
      return read;
    },
    runs: () => ({
      tabUser: (tab) => (tab === 3 ? application : undefined),
      leaveWork: async (id, move) => {
        left.push(id);
        await move();
        return true;
      },
    }),
    changed: () => settled.resolve(),
    failed: settled.reject,
  });
  assert.equal(watch.begins(4), undefined, "a tab no application has tells no one");
  watch.begins(3)?.({ outcome: "applied", site: SITE, from: [FORM], ...end });
  const kept = async () => ({
    status: await workspace(statusOf(application)),
    noted: (await workspace(runsOf(application)))
      .flatMap((run) => run.events)
      .flatMap(({ kind }) => (kind === "applied" || kind === "maybeSent" ? [kind] : [])),
    stopped: left.length,
  });
  return { settled: settled.promise, reads: reading.promise, kept };
}

void test("a form its page said arrived moves the application and stops its turn", async () => {
  const { settled, kept } = await after({});
  await settled;
  assert.deepEqual(await kept(), { status: "applied", noted: ["applied"], stopped: 1 });
});

void test("a form of an application the person moved out of work moves nothing and stops nothing", async () => {
  const { reads, kept } = await after({}, "archived");
  await reads;
  assert.deepEqual(await kept(), { status: "archived", noted: [], stopped: 0 });
});

const ASKS = { status: "in_progress", noted: ["maybeSent"], stopped: 0 };

for (const [what, end] of Object.entries({
  "whose page did not say it arrived": { outcome: "unclear" },
  "of another posting of the employer's": {
    from: ["https://apply.orchard-lane.example/jobs/1234567/apply"],
  },
  "of a site the person did not confirm": { from: ["https://jobs.example.org/apply"] },
} satisfies Record<string, Partial<SendEnd>>))
  void test(`a form ${what} moves nothing, and its line asks`, async () => {
    const { settled, kept } = await after(end);
    await settled;
    assert.deepEqual(await kept(), ASKS);
  });

void test("two addresses name two postings only when both give a number and none is the same", () => {
  const own = ["https://careers.example/jobs?gh_jid=4567890"];
  assert.equal(otherPosting(["https://careers.example/apply?token=4567890"], own), false);
  assert.equal(otherPosting(["https://careers.example/apply/step-2"], own), false);
  assert.equal(otherPosting(["https://careers.example/jobs/7654321"], own), true);
  const id = "0b3c1f6e-7a55-4f0e-9d3a-1c2b3a4d5e6f";
  assert.equal(otherPosting([`https://a.example/${id}/apply`], [`https://a.example/${id}`]), false);
  assert.equal(otherPosting(["https://a.example/7654321"], ["https://a.example/maps"]), false);
});
