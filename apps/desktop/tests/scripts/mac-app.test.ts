import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkMacApp, checkTransport, macApps, tightenTransport } from "../../scripts/mac-app.ts";

const plist = (loads: string) => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
  <dict>
    <key>CFBundleName</key>
    <string>Example</string>
    <key>NSAppTransportSecurity</key>
    <dict>
      <key>NSAllowsLocalNetworking</key>
      <true/>
${loads}
    </dict>
  </dict>
</plist>
`;
const ANY = "      <key>NSAllowsArbitraryLoads</key>\n      <true/>";
const NONE = "      <key>NSAllowsArbitraryLoads</key>\n      <false/>";

/** A folder with a made-up ApplyCalm.app whose Info.plist holds `text`. */
function madeApp(text: string) {
  const output = mkdtempSync(join(tmpdir(), "applycalm-mac-app-"));
  const contents = join(output, "ApplyCalm.app", "Contents");
  mkdirSync(contents, { recursive: true });
  const file = join(contents, "Info.plist");
  writeFileSync(file, text);
  return { output, app: join(output, "ApplyCalm.app"), file };
}

void test("a packed app that lets macOS load any plain http address fails the build", () => {
  const { output, app } = madeApp(plist(ANY));
  try {
    assert.throws(() => checkTransport(app), /NSAllowsArbitraryLoads/);
  } finally {
    rmSync(output, { recursive: true });
  }
});

void test("the packing step turns the setting off and leaves the rest of the file", () => {
  const { output, app, file } = madeApp(plist(ANY));
  try {
    tightenTransport(app);
    assert.equal(readFileSync(file, "utf8"), plist(NONE));
    checkTransport(app);
  } finally {
    rmSync(output, { recursive: true });
  }
});

void test("an app that never names the setting passes, as macOS then asks for https", () => {
  const { output, app } = madeApp(plist(""));
  try {
    tightenTransport(app);
    checkTransport(app);
  } finally {
    rmSync(output, { recursive: true });
  }
});

void test("a file the check cannot read as text fails the build", () => {
  const { output, app } = madeApp("bplist00");
  try {
    assert.throws(() => checkTransport(app), /XML/);
  } finally {
    rmSync(output, { recursive: true });
  }
});

void test("the build finds the app of each processor it packed", () => {
  const output = mkdtempSync(join(tmpdir(), "applycalm-mac-apps-"));
  try {
    for (const folder of ["mac", "mac-arm64"])
      mkdirSync(join(output, folder, "ApplyCalm.app"), { recursive: true });
    writeFileSync(join(output, "ApplyCalm-1.2.3-mac-x64.zip"), "");
    assert.deepEqual(macApps(output), [
      join(output, "mac", "ApplyCalm.app"),
      join(output, "mac-arm64", "ApplyCalm.app"),
    ]);
    rmSync(join(output, "mac"), { recursive: true });
    rmSync(join(output, "mac-arm64"), { recursive: true });
    assert.throws(() => macApps(output), /no app/i);
  } finally {
    rmSync(output, { recursive: true });
  }
});

void test("an app whose signature does not cover its files fails the build", () => {
  const { output, app } = madeApp(plist(NONE));
  try {
    assert.throws(() => checkMacApp(app, { signed: false, forTests: false }), /codesign/);
  } finally {
    rmSync(output, { recursive: true });
  }
});

void test("a test copy passes unsigned, as the next build replaces its files in place", () => {
  const { output, app } = madeApp(plist(NONE));
  try {
    assert.doesNotThrow(() => checkMacApp(app, { signed: false, forTests: true }));
    writeFileSync(join(app, "Contents", "Info.plist"), plist(ANY));
    assert.throws(() => checkMacApp(app, { signed: false, forTests: true }), /ArbitraryLoads/);
  } finally {
    rmSync(output, { recursive: true });
  }
});
