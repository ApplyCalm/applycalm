import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gitIn } from "../lib.ts";
import {
  changesBetween,
  findTestsChangedFaults,
  kindOf,
  readPullRequest,
  type Change,
  type PullRequest,
} from "../tests-changed.ts";

const changed = (path: string, more: Partial<Change> = {}): Change => ({
  path,
  removed: false,
  adds: true,
  sameSettings: false,
  ...more,
});

const SOURCE = changed("packages/core/src/runs.ts");
const TEST = changed("packages/core/tests/runs.test.ts");
const none: PullRequest = { labels: [], body: "" };
const labelled = (label: string, body = "Exemption: the code only moved."): PullRequest => ({
  labels: ["bug", label],
  body,
});

const messagesOf = (changes: readonly Change[], pull = none): string[] =>
  findTestsChangedFaults(changes, pull).map((finding) => `${finding.file}: ${finding.message}`);

void test("a change to source with no test is a fault, and with one it passes", () => {
  assert.deepEqual(messagesOf([SOURCE]), [
    "packages/core/src/runs.ts: The pull request changes source and adds or changes no test.",
  ]);
  assert.deepEqual(messagesOf([SOURCE, TEST]), []);
  assert.deepEqual(messagesOf([SOURCE, changed("apps/desktop/tests/e2e/fill.e2e.ts")]), []);
});

void test("a test the pull request only removes does not count, nor does a test's helper", () => {
  const removed = { ...TEST, removed: true, adds: false };
  assert.equal(messagesOf([SOURCE, removed]).length, 1);
  assert.equal(messagesOf([SOURCE, changed("apps/desktop/tests/e2e/app.ts")]).length, 1);
  assert.equal(messagesOf([SOURCE, { ...TEST, adds: false }]).length, 1);
});

void test("code that is gone takes its tests with it under the refactor label", () => {
  const gone = { removed: true, adds: false };
  const pull = labelled("refactor", "Exemption: nothing used it.");
  assert.deepEqual(
    messagesOf(
      [
        { ...SOURCE, ...gone },
        { ...TEST, ...gone },
      ],
      pull,
    ),
    [],
  );
  assert.deepEqual(messagesOf([SOURCE, { ...TEST, adds: false }], pull), []);
  assert.deepEqual(messagesOf([{ ...TEST, ...gone }], pull), [refused(TEST.path, "refactor")]);
});

void test("a test that nothing runs, or that holds nothing, does not count", () => {
  for (const path of [
    "apps/mobile/tests/fill.e2e.ts",
    "apps/desktop/tests/e2e/fill.e2e.tsx",
    "apps/desktop/tests/e2e/forms/fill.e2e.ts",
    "packages/core/dist/fill.test.ts",
    "packages/core/tests/runs/fill.test.ts",
    "packages/core/src/fill.test.ts",
    "apps/desktop/tests/renderer/Fill.test.tsx",
  ])
    assert.equal(messagesOf([SOURCE, changed(path)]).length, 1, path);
  const root = mkdtempSync(join(tmpdir(), "applycalm-empty-"));
  try {
    const save = (message: string) => {
      gitIn(root, ["add", "--all"]);
      const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
      gitIn(root, [...who, "commit", "--quiet", "--allow-empty", "-m", message]);
    };
    gitIn(root, ["init", "--quiet"]);
    save("Start");
    for (const [name, text] of [
      ["empty", ""],
      ["full", "test();\n"],
      ["tab\tin it", "test();\n"],
    ] as const)
      writeFileSync(join(root, `${name}.e2e.ts`), text);
    save("Add two files");
    assert.deepEqual(
      changesBetween(root, "HEAD~1", "HEAD").map(({ path, adds }) => [path, adds]),
      [
        ["empty.e2e.ts", false],
        ["full.e2e.ts", true],
        ["tab\tin it.e2e.ts", true],
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("documents, lists and workflow files ask for no test", () => {
  const files = ["docs/PRD.md", "checks/skip-list.txt", ".github/workflows/check.yml", "bun.lock"];
  assert.deepEqual(messagesOf(files.map((file) => changed(file))), []);
});

void test("each file has its kind", () => {
  assert.deepEqual(
    [
      "checks/pins.ts",
      "checks/tests/pins.test.ts",
      "apps/desktop/src/renderer/App.tsx",
      "apps/desktop/locales/ar/app.json",
      "spikes/storage-sqlite/probe.ts",
      "packages/core/tests/seed.ts",
      "README.md",
    ].map((path) => kindOf(changed(path))),
    ["source", "test", "source", "words", "spike", "support", "other"],
  );
});

void test("a playbook's text is words, and a change to its settings is source", () => {
  assert.equal(kindOf(changed("playbooks/lever.md", { sameSettings: true })), "words");
  assert.equal(kindOf(changed("playbooks/lever.md")), "source");
});

void test("a label with a written reason exempts what it names", () => {
  assert.deepEqual(messagesOf([SOURCE], labelled("refactor")), []);
  assert.deepEqual(messagesOf([TEST], labelled("tests-only")), []);
  const words = changed("apps/desktop/locales/en/app.json");
  assert.deepEqual(messagesOf([words], labelled("text-only")), []);
  assert.deepEqual(messagesOf([changed("spikes/a/b.ts")], labelled("spike")), []);
});

void test("a label with no reason is a fault, and the template's example is none", () => {
  const message = 'the pull request: The label "refactor" has no written reason.';
  assert.deepEqual(messagesOf([SOURCE], labelled("refactor", "Moves code.")), [message]);
  const template = "<!--\nExemption: why no test changes\n-->\r\nMoves code.";
  assert.deepEqual(messagesOf([SOURCE], labelled("refactor", template)), [message]);
  const open = "Moves code.\n<!-- note -->\n<!--\nExemption: hidden in a comment nobody closed";
  assert.deepEqual(messagesOf([SOURCE], labelled("refactor", open)), [message]);
  assert.deepEqual(messagesOf([SOURCE], labelled("refactor", "Hi.\r\nExemption: moved.")), []);
  const after = "<!-- a -->\nExemption: moved --> there.";
  assert.deepEqual(messagesOf([SOURCE], labelled("refactor", after)), []);
});

const refused = (path: string, label: string) =>
  `${path}: The label "${label}" does not cover this file.`;

void test("a label that does not cover a changed file is a fault", () => {
  assert.deepEqual(messagesOf([SOURCE, TEST], labelled("refactor")), [
    refused(TEST.path, "refactor"),
  ]);
  for (const label of ["tests-only", "text-only", "spike"]) {
    assert.deepEqual(messagesOf([TEST, SOURCE], labelled(label)), [refused(SOURCE.path, label)]);
  }
});

void test("two exemption labels are a fault", () => {
  const pull = { labels: ["refactor", "text-only"], body: "Exemption: both." };
  assert.deepEqual(messagesOf([SOURCE], pull), [
    'the pull request: It has two exemption labels, "refactor" and "text-only".',
  ]);
});

void test("the event gives the labels and the text, and one with no text gives none", () => {
  const event = { pull_request: { labels: [{ name: "refactor" }, { id: 1 }], body: null } };
  assert.deepEqual(readPullRequest(JSON.stringify(event)), { labels: ["refactor"], body: "" });
  assert.deepEqual(readPullRequest(JSON.stringify({ ref: "refs/heads/main" })), none);
});
