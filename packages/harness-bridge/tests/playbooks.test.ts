// Which shipped playbook a page's address matches, and the list the main process reads
// (ATS_PLAYBOOKS §1 and §2). Claude chose these while the owner was away (PROGRESS, Questions 26).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  guardPlaybookOf,
  matchedPart,
  type Playbook,
  playbookFor,
  parsePlaybooks,
} from "../src/playbooks.ts";

// Made-up playbooks: the real Greenhouse one is read in the desktop build's own test.
const BOARD: Playbook = {
  id: "greenhouse",
  sha256: "0".repeat(64),
  name: "Greenhouse",
  version: 1,
  status: "draft",
  url_patterns: ["boards.greenhouse.io/*", "job-boards.greenhouse.io/*", "*?gh_jid=*"],
  tier: "primary",
  requires_login: false,
  form_shape: "single_page",
  allowed_buttons: ["Apply for this job"],
  submit_request_patterns: [],
  posting_closed: [],
  guidance: "## Form quirks\n\nRead the whole form before you fill it.",
};
const STEPS: Playbook = {
  ...BOARD,
  id: "stepwise",
  name: "Stepwise",
  url_patterns: ["*.stepwise.example/apply/*"],
  form_shape: "multi_step",
  status: "tested",
  allowed_buttons: ["Next"],
  submit_request_patterns: ["POST /apply/submit"],
  posting_closed: [],
  guidance: "## Overview\n\nThree steps.",
};
const PATH_ONLY: Playbook = {
  ...BOARD,
  id: "ashby-app",
  name: "Ashby app",
  url_patterns: ["jobs.ashby.example/*/application"],
  status: "tested",
};
const SHIPPED = [BOARD, STEPS, PATH_ONLY];

const idFor = (address: string) => playbookFor(SHIPPED, address)?.id;

void test("a pattern matches the address's host, path and query as a whole, where * is any text", () => {
  assert.equal(idFor("https://boards.greenhouse.io/kestrelmaps/jobs/4012"), "greenhouse");
  assert.equal(idFor("https://job-boards.greenhouse.io/kestrelmaps/jobs/4012"), "greenhouse");
  assert.equal(idFor("https://careers.kestrel.example/jobs?gh_jid=4012"), "greenhouse");
  assert.equal(idFor("https://jobs.stepwise.example/apply/88"), "stepwise");
  assert.equal(idFor("https://boards.greenhouse.io/"), "greenhouse");
  assert.equal(idFor("http://boards.greenhouse.io/kestrelmaps"), "greenhouse");
  assert.equal(idFor("https://jobs.ashby.example/fernbrook/12/application?utm=1"), "ashby-app");
});

void test("an address that only looks like a system's matches no playbook", () => {
  assert.equal(idFor("https://boards.greenhouse.io.evil.example/kestrelmaps"), undefined);
  assert.equal(idFor("https://evil.example/boards.greenhouse.io/kestrelmaps"), undefined);
  assert.equal(idFor("https://boards.greenhouse.io@evil.example/kestrelmaps"), undefined);
  assert.equal(idFor("https://my-boards.greenhouse.io/kestrelmaps"), undefined);
  assert.equal(idFor("https://boards.greenhouse.io:8443/kestrelmaps"), undefined);
  assert.equal(idFor("https://stepwise.example/apply/88"), undefined);
  assert.equal(idFor("https://jobs.stepwise.example/about/apply/88"), undefined);
  assert.equal(idFor("https://careers.kestrel.example/jobs#gh_jid=4012"), undefined);
  assert.equal(idFor("https://careers.kestrel.example/jobs"), undefined);
  assert.equal(idFor("https://employer.example/jobs?ref=.stepwise.example/apply/1"), undefined);
  assert.equal(idFor("https://evil.example/?x=boards.greenhouse.io/apply/1"), undefined);
  assert.equal(idFor("https://jobs.ashby.example/fernbrook/12?next=/application"), undefined);
});

void test("the part matched is the host, path and query, lower-case host, with no fragment or sign-in", () => {
  assert.equal(
    matchedPart("https://user:secret@Boards.Greenhouse.IO/Kestrel/jobs?gh_jid=4012#apply"),
    "boards.greenhouse.io/Kestrel/jobs?gh_jid=4012",
  );
});

void test("only a web page's address has a part to match", () => {
  assert.equal(matchedPart("not an address"), undefined);
  assert.equal(matchedPart("boards.greenhouse.io/kestrelmaps"), undefined);
  assert.equal(matchedPart("file:///boards.greenhouse.io/kestrelmaps"), undefined);
  assert.equal(matchedPart("javascript:alert(1)"), undefined);
  assert.equal(matchedPart(""), undefined);
});

void test("the main process reads the list the build wrote, and refuses one that breaks the schema", () => {
  assert.deepEqual(parsePlaybooks(JSON.stringify(SHIPPED)), SHIPPED);
  assert.throws(() => parsePlaybooks(JSON.stringify([{ ...BOARD, status: "trusted" }])));
  assert.throws(() => parsePlaybooks(JSON.stringify([{ ...BOARD, url_patterns: [] }])));
  assert.throws(() => parsePlaybooks(JSON.stringify([{ ...BOARD, allowed_buttons: [""] }])));
  for (const bad of [
    "*?gh_jid=*",
    "*/*",
    "*:*/*",
    "*.com/*",
    "*greenhouse.io/*",
    "https://boards.greenhouse.io/*",
  ]) {
    assert.throws(
      () => parsePlaybooks(JSON.stringify([{ ...BOARD, status: "tested", url_patterns: [bad] }])),
      `expected tested pattern ${bad} to be rejected`,
    );
  }
  assert.doesNotThrow(() =>
    parsePlaybooks(
      JSON.stringify([
        {
          ...BOARD,
          status: "tested",
          url_patterns: [
            "boards.greenhouse.io/*",
            "*.greenhouse.io/*",
            "localhost:*/*",
            "127.0.0.1:4123/*",
          ],
        },
      ]),
    ),
  );
  assert.throws(() => parsePlaybooks("[{"));
});

void test("a tested playbook ignores hostless wildcard patterns even when constructed in memory", () => {
  const promoted: Playbook = { ...BOARD, status: "tested" };
  assert.equal(
    playbookFor([promoted], "https://careers.kestrel.example/jobs?gh_jid=4012"),
    undefined,
  );
  assert.equal(
    playbookFor([promoted], "https://boards.greenhouse.io/kestrelmaps/jobs/4012")?.id,
    "greenhouse",
  );
});

void test("guardPlaybookOf converts a playbook's guard fields for the action guard", () => {
  assert.deepEqual(guardPlaybookOf(BOARD), {
    status: "draft",
    allowedButtons: ["Apply for this job"],
    submitRequests: [],
    multiStep: false,
  });
  // Layer 3 holds what follows any press, so submitRequests stays empty.
  assert.deepEqual(guardPlaybookOf(STEPS), {
    status: "tested",
    allowedButtons: ["Next"],
    submitRequests: [],
    multiStep: true,
  });
  const localized = parsePlaybooks(
    JSON.stringify([
      {
        ...BOARD,
        status: "tested",
        url_patterns: ["boards.greenhouse.io/*"],
        allowed_buttons: [{ en: "Apply for this job", ar: "قدّم للوظيفة" }, "Next"],
      },
    ]),
  )[0];
  assert.ok(localized !== undefined);
  assert.deepEqual(guardPlaybookOf(localized).allowedButtons, [
    "Apply for this job",
    "قدّم للوظيفة",
    "Next",
  ]);
});
