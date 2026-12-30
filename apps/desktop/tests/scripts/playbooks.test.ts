// The build's reading of the repository's playbooks into the list the main process reads
// (ATS_PLAYBOOKS §2). Bun reads the YAML, so these tests run under `bun test`.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { matchesAddress, parsePlaybooks, playbookFor } from "@applycalm/harness-bridge/playbooks";
import { readPlaybook, readPlaybooks, writePlaybooks } from "../../scripts/playbooks.ts";

function withFolder(body: (folder: string) => void) {
  const folder = mkdtempSync(join(tmpdir(), "playbooks-"));
  try {
    body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("Greenhouse, Lever, and Ashby playbooks ship their facts, guard fields and guidance", () => {
  const shipped = readPlaybooks();
  assert.deepEqual(
    shipped.map((playbook) => playbook.id),
    ["ashby", "greenhouse", "icims", "lever", "successfactors", "taleo", "workday"],
  );
  const greenhouse = shipped.find((playbook) => playbook.id === "greenhouse");
  const lever = shipped.find((playbook) => playbook.id === "lever");
  const ashby = shipped.find((playbook) => playbook.id === "ashby");
  assert.ok(greenhouse !== undefined && lever !== undefined && ashby !== undefined);

  const { guidance, sha256: _, ...facts } = greenhouse;
  assert.deepEqual(facts, {
    id: "greenhouse",
    name: "Greenhouse",
    version: 1,
    status: "tested",
    url_patterns: ["boards.greenhouse.io/*", "job-boards.greenhouse.io/*"],
    tier: "primary",
    requires_login: false,
    form_shape: "single_page",
    allowed_buttons: [],
    submit_request_patterns: [],
    posting_closed: [{ redirect: "job-boards.greenhouse.io/*?error=true" }],
  });
  assert.ok(guidance.startsWith("## Overview"));
  assert.ok(!/draft playbook|still a draft/iu.test(guidance));
  assert.ok(guidance.includes("## Form quirks"));
  assert.ok(guidance.endsWith("The agent does not click the final button. The user does."));
  assert.ok(!guidance.includes("allowed_buttons:"));
  assert.ok(!guidance.includes("Open the box"));
  assert.ok(!guidance.includes("then click the button"));
  assert.ok(guidance.includes("drawn_list"));
  assert.ok(guidance.includes("button_needs_human"));
  // An employer's own page around the form gets none of it, and the form in its frame does.
  assert.equal(playbookFor(shipped, "https://careers.kestrel.example/jobs?gh_jid=4012"), undefined);
  assert.equal(
    playbookFor(shipped, "https://boards.greenhouse.io/embed/job_app?for=kestrel&token=4012")?.id,
    "greenhouse",
  );

  for (const draft of [lever, ashby]) {
    assert.equal(draft.status, "draft");
    assert.equal(draft.tier, "primary");
    assert.equal(draft.requires_login, false);
    assert.equal(draft.form_shape, "single_page");
    assert.deepEqual(draft.allowed_buttons, []);
    assert.deepEqual(draft.submit_request_patterns, []);
    // A playbook is a hint: lists and answer buttons work alike whatever its status.
    assert.doesNotMatch(draft.guidance, /still a draft|drawn_list/);
    assert.ok(draft.guidance.includes("button_needs_human"));
    assert.ok(draft.guidance.endsWith("The agent does not click the final button. The user does."));
  }
  assert.equal(playbookFor(shipped, "https://jobs.lever.co/cedarworks/abc-123/apply")?.id, "lever");
  assert.equal(
    playbookFor(shipped, "https://jobs.eu.lever.co/cedarworks/abc-123/apply")?.id,
    "lever",
  );
  assert.equal(
    playbookFor(shipped, "https://jobs.ashbyhq.com/fernbrook/xyz-999/application")?.id,
    "ashby",
  );
});

void test("a playbook sends an open question to a card, and none says that no button is pressed", () => {
  // The fill prompt asks on a card what nothing answers, so no playbook hands that over.
  for (const { id, guidance } of readPlaybooks()) {
    assert.ok(
      guidance.includes(
        "Any other question the profile and the saved answers leave open goes to `ac_ask_user` instead.",
      ),
      id,
    );
    assert.ok(!guidance.includes("question cannot be answered from"), id);
    assert.ok(!guidance.includes("press no button"), id);
  }
});

void test("each playbook asks about an optional disclosure unless the person has decided", () => {
  for (const { id, guidance } of readPlaybooks()) {
    assert.match(guidance, /ac_qa_lookup[^\n]+ac_ask_user[^\n]+optionalDemographic/, id);
    assert.match(guidance, /blank[^\n]+leave the field untouched/i, id);
    assert.doesNotMatch(guidance, /Leave an optional one empty\./, id);
  }
});

void test("a playbook says only what the tools and the forms do", () => {
  const told = new Map(readPlaybooks().map(({ id, guidance }) => [id, guidance]));
  for (const [id, guidance] of told) {
    // The agent reads a refusal in words, and never its name in the code.
    assert.doesNotMatch(guidance, /`(?:field_changed|no_such_option|sensitive_field)`/, id);
    // A field left to the person holds back no handover, and the approved CV can be the original.
    const checks = guidance.split("## Before handing over for submission")[1] ?? "";
    assert.match(checks, /ac_handoff\(reason: "ready_to_submit"\)/, id);
    for (const line of checks.split("\n").filter((one) => /every required/i.test(one)))
      assert.match(line, /apart from the ones left to the person/, id);
    assert.doesNotMatch(checks, /tailored/, id);
    // What the profile answers is no question, and an optional field may stay empty.
    assert.doesNotMatch(guidance, /question without a saved answer/, id);
  }
  // Equal opportunity questions can follow the employer's, so those are no sure end.
  assert.match(
    told.get("icims") ?? "",
    /the employer's questions too, use `ac_handoff\(reason: "button_needs_human"\)`/,
  );
  // The page that says an application arrived is no further page of its form.
  assert.match(
    told.get("icims") ?? "",
    /hand the tab back only if another page with fields to fill shows[^\n]*mark the application as applied/,
  );
  assert.match(told.get("successfactors") ?? "", /neither a field nor an Add button/);
  assert.doesNotMatch(
    told.get("workday") ?? "",
    /every field empty|refused with other options|other first names/,
  );
  assert.match(
    told.get("lever") ?? "",
    /current company[^\n]*`ac_experience_search` with an empty query/i,
  );
});

void test("a community playbook is a draft that gives its form's shape and no button to press", () => {
  const shipped = readPlaybooks();
  const community = shipped.filter((playbook) => playbook.tier === "community");
  assert.deepEqual(
    community.map(({ id, form_shape }) => [id, form_shape]),
    [
      ["icims", "multi_step"],
      ["successfactors", "single_page"],
      ["taleo", "multi_step"],
      ["workday", "multi_step"],
    ],
  );
  for (const draft of community) {
    assert.equal(draft.status, "draft");
    assert.equal(draft.requires_login, true);
    assert.deepEqual(draft.allowed_buttons, []);
    assert.deepEqual(draft.submit_request_patterns, []);
    assert.ok(draft.guidance.includes("made-up copy"));
    assert.ok(draft.guidance.includes('ac_handoff(reason: "ready_to_submit")'));
    assert.match(draft.guidance, /The user does\.$/);
  }
  const pages = {
    workday: "https://orchard.wd5.myworkdayjobs.com/en-US/careers/job/Gardener_R-1/apply",
    icims: "https://careers-orchard.icims.com/jobs/1042/gardener/job",
    taleo: "https://orchard.taleo.net/careersection/2/jobapply.ftl?job=1042",
    successfactors: "https://career4.successfactors.com/careers?company=orchard",
  };
  for (const [id, address] of Object.entries(pages))
    assert.equal(playbookFor(shipped, address)?.id, id);
  // The systems' own sites, and an address that only names one, get none.
  for (const address of [
    "https://www.icims.com/customers/",
    "https://www.taleo.net/",
    "https://myworkdayjobs.com.orchard.example/apply",
  ])
    assert.equal(playbookFor(shipped, address), undefined);
});

const FRONT = [
  "id: stepwise",
  "name: Stepwise",
  "version: 2",
  "status: tested",
  "url_patterns:",
  '  - "*.stepwise.example/apply/*"',
  "tier: community",
  "requires_login: true",
  "form_shape: multi_step",
  "allowed_buttons: []",
  "submit_request_patterns: []",
  "posting_closed: [{ text: This job is closed }]",
];
const markdown = (front: readonly string[], text = "## Overview\n\nThree steps.\n") =>
  ["---", ...front, "---", "", text].join("\n");

void test("each shipped playbook says what a closed posting answers", () => {
  const signs = Object.fromEntries(readPlaybooks().map((each) => [each.id, each.posting_closed]));
  const redirect = "job-boards.greenhouse.io/*?error=true";
  assert.deepEqual(signs, {
    ashby: [{ status: 404 }],
    greenhouse: [{ redirect }],
    lever: [{ status: 404 }],
    // Nobody has recorded a closed posting of these.
    icims: [],
    successfactors: [],
    taleo: [],
    workday: [],
  });
  // Where a posting closed since 2024 moved to on 2026-12-22, and one that is open.
  assert.ok(matchesAddress(redirect, "https://job-boards.greenhouse.io/kestrel?error=true"));
  assert.ok(!matchesAddress(redirect, "https://job-boards.greenhouse.io/kestrel/jobs/4012"));
});

void test("a playbook carries the hash an administrator reads of its file", () => {
  // As `shasum -a 256 playbooks/greenhouse.md` prints it.
  for (const { id, sha256 } of readPlaybooks()) {
    const file = join(import.meta.dirname, "../../../../playbooks", `${id}.md`);
    assert.equal(sha256, createHash("sha256").update(readFileSync(file)).digest("hex"), id);
  }
});

void test("a playbook's text after its front matter is its guidance", () => {
  const playbook = readPlaybook(markdown(FRONT), "stepwise.md");
  assert.equal(playbook.guidance, "## Overview\n\nThree steps.");
  assert.equal(playbook.form_shape, "multi_step");
  assert.equal(playbook.requires_login, true);
});

void test("a playbook with no front matter, or one that breaks the schema, fails with its file's name", () => {
  assert.throws(() => readPlaybook("## Overview\n", "bare.md"), /bare\.md/);
  assert.throws(() => readPlaybook("---\nid: open\n", "open.md"), /open\.md/);
  const noPatterns = FRONT.filter((line) => !line.includes("url_patterns") && !line.includes('"*'));
  assert.throws(() => readPlaybook(markdown(noPatterns), "nopatterns.md"), /nopatterns\.md/);
  const trusted = FRONT.map((line) => (line === "status: tested" ? "status: trusted" : line));
  assert.throws(() => readPlaybook(markdown(trusted), "trusted.md"), /trusted\.md/);
  // A redirect to any site at all would close postings on a page that says nothing of them.
  const anywhere = FRONT.map((line) =>
    line.startsWith("posting_closed") ? 'posting_closed: [{ redirect: "*?error=true" }]' : line,
  );
  assert.throws(() => readPlaybook(markdown(anywhere), "anywhere.md"), /anywhere\.md/);
});

void test("the build writes beside the main process the list the main process reads", () =>
  withFolder((folder) => {
    writeFileSync(join(folder, "stepwise.md"), markdown(FRONT));
    writeFileSync(join(folder, "notes.txt"), "Not a playbook.");
    const out = join(folder, "out");
    writePlaybooks(out, folder);
    const shipped = parsePlaybooks(readFileSync(join(out, "playbooks.json"), "utf8"));
    assert.deepEqual(shipped, readPlaybooks(folder));
    assert.deepEqual(
      shipped.map((playbook) => playbook.id),
      ["stepwise"],
    );
  }));

void test("a playbook checked out with Windows line endings reads as the same playbook", () => {
  const windows = markdown(FRONT, "## Overview\n\nThree steps.\n").replaceAll("\n", "\r\n");
  assert.deepEqual(
    readPlaybook(windows, "stepwise.md"),
    readPlaybook(markdown(FRONT), "stepwise.md"),
  );
});
