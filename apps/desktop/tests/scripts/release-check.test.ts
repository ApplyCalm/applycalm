import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import {
  begin,
  checksums,
  planOf,
  refuseUnsignedMac,
  refuseWindowsSecrets,
  stillToOpen,
  updateFile,
  withoutSecrets,
} from "../../scripts/release-check.ts";

const ALL = ["mac", "linux", "windows", "guard"];
const MAC_SECRETS = {
  CSC_LINK: "a",
  CSC_KEY_PASSWORD: "b",
  APPLE_API_KEY: "c",
  APPLE_API_KEY_ID: "d",
  APPLE_API_ISSUER: "e",
};

void test("a run with no words does every step and puts the files together", () => {
  assert.deepEqual(planOf([]), { tag: undefined, steps: ALL, whole: true });
  assert.deepEqual(planOf(["v0.1.0"]), { tag: "v0.1.0", steps: ALL, whole: true });
});

void test("a run of some steps does those alone and makes no release", () => {
  assert.deepEqual(planOf(["guard", "linux"]), {
    tag: undefined,
    steps: ["linux", "guard"],
    whole: false,
  });
});

void test("a word it does not know, two tags or a tag for some of the steps stops the run", () => {
  assert.throws(() => planOf(["gaurd"]), /knows no "gaurd"/);
  assert.throws(() => planOf(["v1.0.0", "v2.0.0"]), /one tag/);
  assert.throws(() => planOf(["v1.0.0", "guard"]), /every step/);
});

void test("each file of a release gets its checksum, in the form shasum reads", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-sums-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "b.zip"), "b");
  writeFileSync(join(folder, "a.dmg"), "a");
  assert.equal(
    checksums(folder),
    "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb  a.dmg\n" +
      "3e23e8160039594a33894f6564e1b1348bbd7a0088d42c4acb73eeaed59c009d  b.zip\n",
  );
});

void test("a release holds the file by which each system's app finds its update", () => {
  const names = ["builder-debug.yml", "app-update.yml", "ApplyCalm-1.0.0-mac-x64.zip"];
  assert.equal(updateFile([...names, "latest-mac.yml"], "pack-mac"), "latest-mac.yml");
  assert.equal(updateFile(["latest.yml"], "pack-win"), "latest.yml");
  assert.throws(() => updateFile(names, "pack-linux"), /pack-linux has no file/);
});

void test("no step but the signed build gets a signing secret", () => {
  const secrets = {
    CSC_LINK: "a",
    CSC_KEY_PASSWORD: "b",
    APPLE_API_KEY: "c",
    AZURE_CLIENT_SECRET: "d",
  };
  assert.deepEqual(withoutSecrets({ ...secrets, PATH: "/usr/bin" }), { PATH: "/usr/bin" });
});

void test("a run with Windows' signing secrets stops, as its installer would come out unsigned", () => {
  assert.throws(() => refuseWindowsSecrets({ AZURE_CLIENT_SECRET: "d" }), /Windows workflow/);
  assert.doesNotThrow(() => refuseWindowsSecrets({ CSC_LINK: "a", PATH: "/usr/bin" }));
});

void test("a release stops without the secrets that sign its Mac apps, and a trial goes on", () => {
  assert.throws(() => refuseUnsignedMac("v0.1.0", { PATH: "/usr/bin" }), /v0\.1\.0.*unsigned/);
  assert.throws(
    () => refuseUnsignedMac("v0.1.0", { ...MAC_SECRETS, APPLE_API_ISSUER: "" }),
    /APPLE_API_ISSUER/,
  );
  assert.doesNotThrow(() => refuseUnsignedMac("v0.1.0", MAC_SECRETS));
  assert.doesNotThrow(() => refuseUnsignedMac(undefined, {}));
});

/** A `dist` folder in which an earlier release and an earlier trial each left an app. */
function earlierRuns(t: TestContext) {
  const dist = mkdtempSync(join(tmpdir(), "applycalm-dist-"));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  const left = (name: string) => {
    mkdirSync(join(dist, name));
    writeFileSync(join(dist, name, "ApplyCalm-0.0.1-mac-arm64.dmg"), name);
    return () => existsSync(join(dist, name));
  };
  return { dist, release: left("release"), trial: left("release-trial") };
}

void test("a release that stops leaves no earlier installers in the folder that is published", (t) => {
  const unsigned = earlierRuns(t);
  assert.throws(() => begin(planOf(["v0.1.0"]), {}, unsigned.dist), /unsigned/);
  assert.equal(unsigned.release(), false);
  const windows = earlierRuns(t);
  const env = { ...MAC_SECRETS, AZURE_CLIENT_SECRET: "d" };
  assert.throws(() => begin(planOf(["v0.1.0"]), env, windows.dist), /Windows workflow/);
  assert.equal(windows.release(), false);
  const signed = earlierRuns(t);
  const folder = begin(planOf(["v0.1.0"]), MAC_SECRETS, signed.dist);
  assert.equal(folder, join(signed.dist, "release"));
  assert.equal(signed.release(), false);
});

void test("a trial puts its unsigned apps in a folder of its own", (t) => {
  const whole = earlierRuns(t);
  assert.equal(begin(planOf([]), {}, whole.dist), join(whole.dist, "release-trial"));
  assert.deepEqual([whole.release(), whole.trial()], [true, false]);
  const part = earlierRuns(t);
  begin(planOf(["mac"]), {}, part.dist);
  assert.deepEqual([part.release(), part.trial()], [true, true]);
});

void test("a run names each system whose app it packed and did not open", () => {
  assert.deepEqual(stillToOpen(["mac", "linux", "windows", "guard"], {}), ["windows"]);
  assert.deepEqual(stillToOpen(["mac", "windows"], MAC_SECRETS), ["mac", "windows"]);
  assert.deepEqual(stillToOpen(["mac", "linux"], {}), []);
});
