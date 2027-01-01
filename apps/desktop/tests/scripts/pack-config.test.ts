import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Configuration } from "electron-builder";
import { buildTarget } from "../../scripts/build-target.ts";
import { encryptsCookies, packConfig, updatesOf } from "../../scripts/pack-config.ts";
import type { Signing } from "../../scripts/signing.ts";
import { LINK_SCHEME } from "../../src/shared/job-link.ts";

const packed = (args: readonly string[], signing: Signing) =>
  packConfig(buildTarget(args), {
    output: "/tmp/example",
    electronVersion: "1.2.3",
    distribution: { electronDist: "/tmp/electron" },
    signing,
    legal: "/tmp/legal",
    command: "/tmp/command",
  });

const configOf = (...args: string[]) => packed(args, { signed: false });

const encrypts = (signed: boolean, ...args: string[]) =>
  packed(args, { signed }).electronFuses.enableCookieEncryption;

/** The same of a build for `system` that is no installer. */
const plain = (system: NodeJS.Platform, ...args: string[]) =>
  encryptsCookies(buildTarget(args), { signed: false }, system);

const AZURE = {
  endpoint: "https://signing.example",
  codeSigningAccountName: "example-account",
  certificateProfileName: "example-profile",
  publisherName: "Example Publisher",
};

void test("an app a person installs has its icon, its category and one archive", () => {
  const config = configOf("--mac");
  assert.equal(config.appId, "com.applycalm.desktop");
  assert.equal(config.asar, true);
  assert.equal(config.mac.category, "public.app-category.productivity");
  assert.ok(existsSync(config.mac.icon), `${config.mac.icon} is missing`);
});

void test("an installer looks for a newer version among this repository's releases", () => {
  const { publish } = configOf("--win");
  assert.deepEqual(publish, { provider: "github", owner: "ApplyCalm", repo: "applycalm" });
});

const brings = (signed: boolean, ...args: string[]) => updatesOf(buildTarget(args), { signed });

void test("an app replaces itself, but for an unsigned Mac app and a copy of no installer", () => {
  assert.deepEqual(
    [brings(true, "--mac"), brings(false, "--win"), brings(false, "--linux")],
    ["app", "app", "app"],
  );
  assert.equal(brings(false, "--mac"), "person");
  assert.deepEqual([brings(false), brings(false, "--test")], ["nobody", "nobody"]);
});

void test("an unsigned Mac build picks no identity from the keychain of whoever builds it", () => {
  for (const args of [["--mac"], []]) {
    const { mac }: Configuration = configOf(...args);
    assert.equal(mac?.identity, null);
  }
});

void test("a test build keeps out of the Dock and has a bundle ID of its own", () => {
  const config = configOf("--test");
  assert.equal(config.appId, "com.applycalm.desktop.test");
  assert.equal(config.asar, false);
  assert.deepEqual(config.mac.extendInfo, { LSUIElement: true });
});

// An unsigned app's identity is its exact bytes, so after each update macOS would ask the person
// for their keychain password before the app could read its own cookie key.
void test("only a build whose cookie key survives an update encrypts its cookies", () => {
  for (const args of [["--mac"], ["--test"], ["--linux"]]) {
    assert.equal(encrypts(false, ...args), false, args.join(" "));
  }
  assert.equal(encrypts(true, "--mac"), true);
  // Windows ties the key to the person's own account and never asks.
  assert.equal(encrypts(false, "--win"), true);
  // A plain folder is for the computer it is built on, and its app opens the same data folder.
  assert.deepEqual([plain("win32"), plain("darwin"), plain("linux")], [true, false, false]);
  assert.equal(plain("win32", "--test"), false);
  assert.equal(encrypts(false), plain(process.platform));
});

void test("a signed Mac build is hardened, notarized and fails without its certificate", () => {
  const { mac } = packed(["--mac"], { signed: true });
  assert.equal("identity" in mac, false);
  assert.equal(mac.hardenedRuntime, true);
  assert.equal(mac.notarize, true);
  assert.equal(mac.forceCodeSigning, true);
  assert.equal(mac.entitlements, mac.entitlementsInherit);
  const granted = readFileSync(mac.entitlements, "utf8").match(/<key>.*<\/key>/g);
  assert.deepEqual(granted, ["<key>com.apple.security.cs.allow-jit</key>"]);
});

// Apple timestamps each signature, and an app holds over 200 .pak files, most of them languages.
// The signature of the framework around them covers them too.
void test("a signed Mac build signs its programs one by one, and no .pak file", () => {
  const { mac }: Configuration = packed(["--mac"], { signed: true });
  const patterns = [mac?.signIgnore ?? []].flat();
  const framework = "ApplyCalm.app/Contents/Frameworks/Electron Framework.framework";
  const skips = (file: string) => patterns.some((it) => new RegExp(it).test(file));
  assert.ok(skips(`${framework}/Versions/A/Resources/ar.lproj/locale.pak`));
  for (const signed of [
    "ApplyCalm.app",
    "ApplyCalm.app/Contents/MacOS/ApplyCalm",
    framework,
    `${framework}/Versions/A/Electron Framework`,
    `${framework}/Versions/A/Libraries/libffmpeg.dylib`,
  ])
    assert.equal(skips(signed), false, signed);
});

void test("an unsigned Mac build is not sent to Apple", () => {
  assert.equal(configOf("--mac").mac.notarize, false);
  assert.equal(configOf("--mac").mac.hardenedRuntime, false);
});

void test("the Windows installer needs no administrator and is signed only with an account", () => {
  const config = configOf("--win");
  assert.equal(config.nsis.perMachine, false);
  assert.equal("azureSignOptions" in config.win, false);
  assert.ok("signExecutable" in config.win);
  assert.equal(config.win.signExecutable, false);
  const { win } = packed(["--win"], { signed: true, azure: AZURE });
  assert.ok("azureSignOptions" in win);
  assert.deepEqual([win.azureSignOptions, win.forceCodeSigning], [AZURE, true]);
});

void test("the Linux packages name the libraries the app needs", () => {
  const { deb, linux } = configOf("--linux");
  assert.ok(deb.depends.includes("libnss3"));
  assert.ok(deb.depends.includes("libgtk-3-0t64 | libgtk-3-0"));
  assert.equal(linux.executableName, "applycalm");
});

// Given a picture, electron-builder converts it with a tool that never ended on GitHub's machines.
void test("the Mac and Windows packages have an icon file that needs no conversion", () => {
  const icns = readFileSync(configOf("--mac").mac.icon);
  assert.equal(icns.toString("latin1", 0, 4), "icns");
  // ic10 is the picture of 1024 pixels.
  assert.ok(icns.includes("ic10"));
  const ico = readFileSync(configOf("--win").win.icon);
  assert.equal(ico.readUInt32LE(0), 0x1_00_00);
  // A width of 0 is 256 pixels, the largest an entry can name.
  const widths = Array.from({ length: ico.readUInt16LE(4) }, (_, at) => ico[6 + at * 16]);
  for (const width of [0, 16, 32]) assert.ok(widths.includes(width), String(width));
});

// Linux menus look in a folder for each size, and electron-builder does not shrink a single picture.
void test("the Linux packages have the icon in each size a menu looks for", () => {
  const folder = configOf("--linux").linux.icon;
  const sizes = readdirSync(folder).map((name) => {
    const picture = readFileSync(join(folder, name));
    const width = picture.readUInt32BE(16);
    assert.equal(picture.readUInt32BE(20), width, name);
    assert.equal(name, `${width}x${width}.png`);
    return width;
  });
  assert.deepEqual(
    sizes.toSorted((a, b) => a - b),
    [16, 24, 32, 48, 64, 128, 256, 512],
  );
});

void test("every build carries the licences of what it holds, and the command line tool", () => {
  for (const args of [[], ["--mac"], ["--win"], ["--linux"], ["--test"]])
    assert.deepEqual(configOf(...args).extraResources, [
      { from: "/tmp/legal", to: "legal" },
      { from: "/tmp/command", to: "bin" },
    ]);
});

void test("every build refuses to run as plain Node or to open an inspector", () => {
  for (const args of [[], ["--mac"], ["--win"], ["--linux"], ["--test"]]) {
    const fuses = configOf(...args).electronFuses;
    assert.equal(fuses.runAsNode, false);
    assert.equal(fuses.enableNodeOptionsEnvironmentVariable, false);
    assert.equal(fuses.enableNodeCliInspectArguments, false);
  }
});

// electron-builder writes the scheme into the Mac app and into the Linux package's menu entry. Its
// NSIS target writes none, so the app registers itself on Windows (job-links.ts).
void test("an app a person installs tells the system which links are for it", () => {
  for (const system of ["--mac", "--linux"])
    assert.deepEqual(configOf(system).protocols, [
      { name: "Open in ApplyCalm", schemes: [LINK_SCHEME], role: "Viewer" },
    ]);
});

void test("a development or a test build tells the system of no link", () => {
  for (const args of [[], ["--test"]])
    assert.deepEqual(configOf(...args).protocols, [], args.join(" "));
});
