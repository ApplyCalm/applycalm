// The browser's profiles and where each one's sign-ins are on the disk (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { partitionOf, profileFolder, profileOfFolder } from "../src/browser-profiles.ts";
import { FIRST_PROFILE, isProfileId } from "../src/profile-id.ts";

const WORK = "0f8fad5b-d9cb-469f-a165-70867728950e";

void test("the first profile keeps the folder its sign-ins were in before there were others", () => {
  assert.equal(partitionOf(FIRST_PROFILE), "persist:applycalm-profile-1");
  const folder = join("data", "Partitions", "applycalm-profile-1");
  assert.equal(profileFolder("data", FIRST_PROFILE), folder);
});

void test("another profile has a session and a folder of its own", () => {
  assert.equal(partitionOf(WORK), `persist:applycalm-profile-${WORK}`);
  assert.equal(
    profileFolder("data", WORK),
    join("data", "Partitions", `applycalm-profile-${WORK}`),
  );
  assert.equal(profileOfFolder(`applycalm-profile-${WORK}`), WORK);
});

void test("no id reaches another folder", () => {
  for (const id of ["", "2", "1/..", "..", `${WORK}/..`, WORK.toUpperCase(), `${WORK}\n`]) {
    assert.equal(isProfileId(id), false, id);
    assert.throws(() => partitionOf(id));
    assert.throws(() => profileFolder("data", id));
  }
  for (const folder of ["print-cv", "applycalm-profile-", "applycalm-profile-2", "1"])
    assert.equal(profileOfFolder(folder), undefined, folder);
});

/** The shipped source of the browser, each file with its name and without its comments. */
function sources(): [string, string][] {
  const src = join(import.meta.dirname, "..", "src");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" });
  return files
    .filter((file) => file.endsWith(".ts"))
    .map((file) => [
      file,
      readFileSync(join(src, file), "utf8").replace(/^\s*(?:\/\/|\/?\*).*$/gm, ""),
    ]);
}

void test("one function alone makes the session of a profile, and it locks each one", () => {
  const making = sources().filter(([, code]) => /\bfromPartition\(/.test(code));
  assert.deepEqual(
    making.map(([file]) => file),
    ["tab.ts"],
  );
  const code = making[0]?.[1] ?? "";
  assert.equal(code.split(/\bfromPartition\(/).length, 2);
  const made = /export function sessionOf\(profile: string\): Session \{([\s\S]*?)\n\}/.exec(code);
  assert.match(
    made?.[1] ?? "",
    /const own = session\.fromPartition\(partitionOf\(profile\)\);\s+lockSession\(own\);\s+return own;/,
  );
});
