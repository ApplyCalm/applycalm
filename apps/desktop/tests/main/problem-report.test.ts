// The technical details of a problem report and the address it opens on GitHub (PRIVACY.md).
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReport, issueAddress, problemDetails } from "../../src/main/problem-report.ts";
import type { KnownProviders } from "../../src/shared/known-providers.ts";
import type { ProviderOverview } from "../../src/shared/providers.ts";
import { TITLE_MAX } from "../../src/shared/problem-report.ts";

// Made-up data only (AGENTS.md, rule 8).
const APP = {
  appVersion: "0.1.0",
  electronVersion: "44.1.0",
  nodeVersion: "26.6.0",
  platform: "darwin",
  arch: "arm64",
};
const tool = (id: ProviderOverview["id"], version: string, state = "found" as const) => ({
  kind: "tool" as const,
  checkedAt: "2026-12-04T11:00:00.000Z",
  overview: {
    id,
    state,
    version,
    binaryPath: "/Users/mona.haddad/bin/tool",
    foundIn: "configured" as const,
    desktopApp: false,
    installable: true,
  },
});
const missing = (id: ProviderOverview["id"]) => {
  const { overview, ...entry } = tool(id, "");
  return { ...entry, overview: { ...overview, state: "missing" as const } };
};
const detailsOf = (tools: KnownProviders, errors: Parameters<typeof problemDetails>[0]["errors"]) =>
  problemDetails({ ...APP, tools, errors });

void test("the details name the versions, the system, the tools and the last errors", () => {
  const errors = [
    { at: "2026-12-04T11:14:03.120Z", kind: "windowBack", name: "string", places: [] },
    {
      at: "2026-12-04T11:18:41.007Z",
      kind: "jobAction",
      name: "TypeError",
      code: "ENOENT",
      places: ["main.js:12:345", "chunks/profile-1a2b3c.js:3:9"],
    },
  ] as const;
  assert.equal(
    detailsOf([tool("codex", "0.162.0"), tool("claude", "3.1.4"), missing("pi")], errors),
    [
      "ApplyCalm: 0.1.0",
      "Electron: 44.1.0",
      "Node: 26.6.0",
      "Platform: darwin (arm64)",
      "AI tools: codex 0.162.0, claude 3.1.4",
      "Last errors:",
      "2026-12-04T11:14:03.120Z windowBack string",
      "2026-12-04T11:18:41.007Z jobAction TypeError ENOENT",
      "  main.js:12:345",
      "  chunks/profile-1a2b3c.js:3:9",
    ].join("\n"),
  );
});

void test("with no tool and no error, the details say so", () => {
  assert.match(detailsOf([], []), /\nAI tools: none found\nLast errors: none$/);
});

void test("a tool that says a path or a sentence as its version adds no version", () => {
  for (const said of ["/Users/mona.haddad/bin", "Hello Mona Haddad, 1.2.3", "1.2.3 mona@x.example"])
    assert.match(detailsOf([tool("kiro", said)], []), /\nAI tools: kiro \(unrecognized\)\n/);
});

void test("a tool's test version is named, and no other words after a version are", () => {
  for (const version of ["1.14.2-beta.3", "0.163.0-alpha", "2.0.0-rc.1"])
    assert.ok(
      detailsOf([tool("opencode", version)], []).includes(`AI tools: opencode ${version}\n`),
    );
  assert.match(detailsOf([tool("opencode", "1.14.2-mona.3")], []), /opencode \(unrecognized\)/);
});

void test("a Codex account and a tool's models add nothing", () => {
  const entries: KnownProviders = [
    { kind: "pi", models: [{ id: "made-up/mona", name: "Mona", reasoningEfforts: [] }] },
    tool("codex", "0.162.0"),
  ];
  assert.match(detailsOf(entries, []), /\nAI tools: codex 0\.162\.0\n/);
});

const REPOSITORY = "https://github.com/ApplyCalm/applycalm/issues/new";
const lengthOf = (title: string, body: string) => {
  const address = new URL(REPOSITORY);
  address.searchParams.set("title", title);
  address.searchParams.set("body", body);
  return address.href.length;
};
/** The longest text of `letter` whose address keeps under `limit`. */
function longest(letter: string, limit: number): string {
  let text = "";
  while (lengthOf("t", text + letter) < limit) text += letter;
  return text;
}

void test("the address is our repository's, whatever the text says", () => {
  const texts = [
    "& body=x#y?title=z",
    "https://evil.example/\n../..",
    "a+b %2F",
    "مشكلة في السيرة",
  ];
  for (const text of texts) {
    const { address, whole } = issueAddress({ title: text, body: `${text}\n\n${text}` }, "darwin");
    const { origin, pathname, hash, searchParams } = new URL(address);
    assert.equal(origin + pathname + hash, REPOSITORY);
    assert.deepEqual([...searchParams.keys()], ["title", "body"]);
    assert.equal(searchParams.get("title"), text);
    assert.equal(searchParams.get("body"), `${text}\n\n${text}`);
    assert.equal(whole, true);
  }
});

void test("a text over the limit of its system leaves the title alone, in each script", () => {
  for (const [platform, limit] of [
    ["darwin", 4500],
    ["linux", 4500],
    ["win32", 2000],
  ] as const) {
    for (const letter of ["a", "م", "漢"]) {
      const body = longest(letter, limit);
      const fits = issueAddress({ title: "t", body }, platform);
      assert.equal(fits.whole, true);
      assert.ok(fits.address.length < limit);
      const over = issueAddress({ title: "t", body: body + letter }, platform);
      assert.deepEqual(over, { address: `${REPOSITORY}?title=t`, whole: false });
    }
  }
});

void test("the longest title fits on every system", () => {
  const { address } = issueAddress({ title: "漢".repeat(TITLE_MAX), body: "漢" }, "win32");
  assert.ok(address.length < 2000, String(address.length));
});

const damaged = () => Promise.reject(new Error("The file is damaged"));

void test("a workspace nobody can read leaves the rest of the check, and the check says so", async () => {
  const draft = { title: "It stops", body: "Mona Haddad, mona@example.com" };
  const person = { name: "Mona Haddad", email: "", phone: "", companies: [] };
  assert.deepEqual(await checkReport(draft, "darwin", async () => person), {
    whole: true,
    mayHold: ["name", "email"],
    knewPerson: true,
  });
  assert.deepEqual(await checkReport(draft, "darwin", damaged), {
    whole: true,
    mayHold: ["email"],
    knewPerson: false,
  });
});
