// Which site ask the page is told is about an Ashby form, by the playbooks the app ships (the
// owner, 2026-12-22). The build's reader needs Bun, so these tests run under `bun test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent } from "../../src/shared/job.ts";
import { withAshbyMarked } from "../../src/main/ashby-form.ts";
import { readPlaybooks } from "../../scripts/playbooks.ts";

// Made-up data only (AGENTS.md, rule 8).
const at = "2026-12-22T09:14:00.000Z";
const ask = (address: string): FeedEvent => ({
  kind: "site",
  address,
  domain: new URL(address).hostname,
  at,
});
const marked = (event: FeedEvent) => withAshbyMarked(readPlaybooks(), [event]);

void test("a site ask about a form on Ashby is marked, and the rest of it stays as it was", () => {
  // The guard reads a host with a final dot as the same site, so its answers are typed there too.
  for (const host of ["jobs.ashbyhq.com", "jobs.ashbyhq.com."]) {
    const event = ask(`https://${host}/orchard-lane/4012/application`);
    assert.deepEqual(marked(event), [{ ...event, ashby: true }], host);
  }
});

void test("a site ask about any other form, and any other event, stays as it was", () => {
  const others: readonly FeedEvent[] = [
    ask("https://job-boards.greenhouse.io/orchardlane/jobs/4012"),
    ask("https://jobs.lever.co/orchardlane/4012/apply"),
    ask("https://careers.orchard-lane.example/jobs/4012?from=jobs.ashbyhq.com/orchard-lane"),
    ask("https://jobs.ashbyhq.com.orchard.example/orchard-lane/4012"),
    { kind: "step", step: "foundApplyPage", detail: "https://jobs.ashbyhq.com/orchard-lane", at },
  ];
  for (const event of others) assert.deepEqual(marked(event), [event]);
});
