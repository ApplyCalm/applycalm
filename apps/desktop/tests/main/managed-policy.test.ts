// The file by which an organisation sets up this ApplyCalm (ARCHITECTURE §4.4): what it may say, and
// that any other file stops the start. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { keepOffSites, keptOff } from "@applycalm/browser-engine/guard/managed";
import {
  keepToPolicy,
  PolicyUnread,
  policyPath,
  readPolicy,
} from "../../src/main/managed-policy.ts";

const folder = mkdtempSync(join(tmpdir(), "applycalm-policy-"));
after(() => {
  keepOffSites([]);
  rmSync(folder, { recursive: true, force: true });
});
const file = join(folder, "policy.json");
const SCHOOL = { schemaVersion: 1, organization: "Harbour University Career Service" };

function read(policy: unknown) {
  writeFileSync(file, JSON.stringify(policy));
  return readPolicy(file);
}

void test("the file is where only an administrator writes, on each system", () => {
  assert.equal(policyPath("darwin"), "/Library/Application Support/ApplyCalm/policy.json");
  assert.equal(policyPath("win32"), "C:\\Program Files\\ApplyCalm\\policy.json");
  assert.equal(policyPath("linux"), "/etc/applycalm/policy.json");
});

void test("a computer with no file has no policy, and one with a file keeps the agent off its sites", async () => {
  assert.equal(await keepToPolicy(undefined), undefined);
  assert.equal(await keepToPolicy(join(folder, "none", "policy.json")), undefined);
  const supportUrl = "https://careers.harbour-university.example/help";
  const sites = ["bücher.example", "Portal.Harbour-University.example.", "bücher.example"];
  assert.deepEqual(await read({ ...SCHOOL, supportUrl, limits: { sites } }), {
    organization: SCHOOL.organization,
    supportUrl,
    // As the address of a page spells them, each once.
    sites: ["portal.harbour-university.example", "xn--bcher-kva.example"],
    playbooks: undefined,
  });
  assert.equal(keptOff("https://portal.harbour-university.example/jobs"), false);
  await keepToPolicy(file);
  assert.equal(keptOff("https://portal.harbour-university.example/jobs"), true);
  assert.equal(keptOff("https://shop.xn--bcher-kva.example/"), true);
});

void test("a file that names the organisation alone is one, and a Windows editor's mark costs nothing", async () => {
  const plain = {
    organization: SCHOOL.organization,
    supportUrl: undefined,
    sites: [],
    playbooks: undefined,
  };
  assert.deepEqual(await read({ ...SCHOOL, organization: ` ${SCHOOL.organization} ` }), plain);
  writeFileSync(file, `\uFEFF${JSON.stringify(SCHOOL)}`);
  assert.deepEqual(await readPolicy(file), plain);
});

const HASH = "810aaf306da19d1de2cde27f0347ba3e65dbcf6a510422f9e732e9af05e39757";

void test("a file can name the playbooks that were reviewed, and none of them", async () => {
  // PowerShell's Get-FileHash writes capitals.
  const playbooks = [{ id: "greenhouse", sha256: HASH.toUpperCase() }];
  assert.deepEqual((await read({ ...SCHOOL, limits: { playbooks } }))?.playbooks, [
    { id: "greenhouse", sha256: HASH },
  ]);
  assert.deepEqual((await read({ ...SCHOOL, limits: { playbooks: [] } }))?.playbooks, []);
});

void test("a file that says anything else is refused whole, and the error names it", async () => {
  const wrong: readonly unknown[] = [
    null,
    {},
    { ...SCHOOL, schemaVersion: 2 },
    { ...SCHOOL, organization: " " },
    { ...SCHOOL, organization: "x".repeat(121) },
    { ...SCHOOL, supportUrl: "http://careers.harbour-university.example/" },
    { ...SCHOOL, supportUrl: "file:///etc/passwd" },
    // A limit of a later version, which this one would not keep.
    { ...SCHOOL, limits: { sites: [], providers: [] } },
    ...[
      "greenhouse",
      { id: "greenhouse" },
      { id: "", sha256: HASH },
      { id: "greenhouse.md", sha256: HASH },
      { id: "greenhouse", sha256: HASH.slice(1) },
      { id: "greenhouse", sha256: HASH, version: 1 },
    ].map((playbook) => ({ ...SCHOOL, limits: { playbooks: [playbook] } })),
    {
      ...SCHOOL,
      limits: { playbooks: Array.from({ length: 1001 }, () => ({ id: "lever", sha256: HASH })) },
    },
    { ...SCHOOL, sites: ["portal.example.org"] },
    ...["com", "", ".example.org", "a..example.org", "*.example.org", "https://a.example.org"].map(
      (site) => ({ ...SCHOOL, limits: { sites: [site] } }),
    ),
    ...["example.org:8080", "example.org/jobs", "rana@example.org", "a b.example"].map((site) => ({
      ...SCHOOL,
      limits: { sites: [site] },
    })),
    { ...SCHOOL, limits: { sites: Array.from({ length: 1001 }, (_, at) => `s${at}.example`) } },
  ];
  for (const policy of wrong)
    await assert.rejects(read(policy), (error) => {
      assert.ok(error instanceof PolicyUnread, JSON.stringify(policy));
      assert.equal(error.file, file);
      return true;
    });
});

void test("a file that can't be read or is no text in JSON is refused too", async () => {
  for (const bytes of [Buffer.from(""), Buffer.from("{"), Buffer.from([0x22, 0xff, 0x22])]) {
    writeFileSync(file, bytes);
    await assert.rejects(readPolicy(file), PolicyUnread);
  }
  const instead = join(folder, "folder.json");
  mkdirSync(instead);
  await assert.rejects(readPolicy(instead), PolicyUnread);
  // A link device management made, whose own file is not there yet.
  const link = join(folder, "link.json");
  symlinkSync(join(folder, "not-there.json"), link);
  await assert.rejects(readPolicy(link), PolicyUnread);
});
