// The start of an application the agent of another one suggested (ARCHITECTURE §3.6): the agent's
// words, link and names are no message of the person's.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { JobRun, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

const LINK = "https://kestrelmaps.example/careers/frontend-maps";

/** The feed of an application added on a yes, with `runs` and the changes in `part`. */
function feedOf(runs: readonly JobRun[], part: Partial<JobView["application"]> = {}) {
  const base = view(runs, { wrote: [{ text: "Use my Porto address.", sentAt: at(45) }] });
  const application = { ...base.application, ...part };
  return applicationOf({ ...base, suggestedAt: at(0), application }, WORDS, NOW).feed;
}
const SUGGESTED = { kind: "suggested", at: new Date(at(0)) } as const;

void test("the feed opens with who suggested the job, and a message of the person's stays theirs", () => {
  const [first, ...rest] = feedOf([]);
  assert.deepEqual(first, { ...SUGGESTED, link: LINK });
  assert.deepEqual(
    rest.flatMap((item) => (item.kind === "person" ? [item.text] : [])),
    ["Use my Porto address."],
  );
});

void test("a link the search found is the agent's step, and a job without one shows none", () => {
  const found = { kind: "step", step: "foundJob", detail: LINK, at: at(9) } as const;
  assert.deepEqual(feedOf([run([])])[0], { ...SUGGESTED, link: LINK });
  const searched = feedOf([run([found])]);
  assert.deepEqual(searched[0], SUGGESTED);
  assert.deepEqual(
    searched.flatMap((item) => (item.kind === "run" ? item.steps : [])),
    [{ at: new Date(at(9)), step: "foundJob", detail: LINK }],
  );
  assert.deepEqual(feedOf([], { sourceUrl: null })[0], SUGGESTED);
});

void test("a job an agent outside ApplyCalm suggested is told apart", () => {
  const { application, ...base } = view([]);
  const outside = { ...base, application, suggestedAt: at(0), suggestedOutside: true } as const;
  const [first] = applicationOf(outside, WORDS, NOW).feed;
  assert.deepEqual(first, { ...SUGGESTED, link: LINK, outside: true });
});
