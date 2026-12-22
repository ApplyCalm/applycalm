import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, test } from "node:test";
import {
  findTool,
  hasDesktopApp,
  piInstallation,
  parseToolVersion,
  pathOf,
  readToolVersion,
  searchRoots,
  type SearchRoots,
  type ToolSpec,
} from "../../src/main/provider-find.ts";
import { PROVIDERS } from "../../src/main/provider-catalog.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-provider-find-"));
after(() => rmSync(root, { recursive: true, force: true }));

/** Writes a made-up tool that prints `printed` for --version. */
function plantTool(path: string, printed: string): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\necho ${JSON.stringify(printed)}\n`);
  chmodSync(path, 0o755);
  return path;
}

function rootsIn(name: string): SearchRoots {
  const base = join(root, name);
  mkdirSync(join(base, "bin"), { recursive: true });
  mkdirSync(join(base, "home"), { recursive: true });
  mkdirSync(join(base, "Applications"), { recursive: true });
  return {
    pathDirs: [join(base, "bin")],
    home: join(base, "home"),
    appDirs: [join(base, "Applications")],
    platform: "darwin",
  };
}

const SPEC: ToolSpec = {
  binaries: ["madeup"],
  vendorDirs: [".madeup/bin"],
  desktopApps: ["Madeup.app"],
  desktopClis: (roots) =>
    roots.appDirs.map((dir) => join(dir, "Madeup.app", "Contents", "Resources", "madeup")),
};

void test("findTool takes the PATH first, then the vendor folder, then the desktop app", () => {
  const roots = rootsIn("order");
  assert.equal(findTool(SPEC, roots, null), null);

  const inApp = plantTool(
    join(roots.appDirs[0] ?? "", "Madeup.app", "Contents", "Resources", "madeup"),
    "madeup 1.0.0",
  );
  assert.deepEqual(findTool(SPEC, roots, null), { path: inApp, foundIn: "desktopApp" });

  const inVendor = plantTool(join(roots.home, ".madeup", "bin", "madeup"), "madeup 1.1.0");
  assert.deepEqual(findTool(SPEC, roots, null), { path: inVendor, foundIn: "vendor" });

  const onPath = plantTool(join(roots.pathDirs[0] ?? "", "madeup"), "madeup 1.2.0");
  assert.deepEqual(findTool(SPEC, roots, null), { path: onPath, foundIn: "path" });
});

void test("findTool names a PATH folder that is the vendor's own folder as the vendor's", () => {
  const roots = rootsIn("vendor-on-path");
  const vendorDir = join(roots.home, ".madeup", "bin");
  const tool = plantTool(join(vendorDir, "madeup"), "madeup 2.0.0");
  const withVendorOnPath = { ...roots, pathDirs: [vendorDir, ...roots.pathDirs] };
  assert.deepEqual(findTool(SPEC, withVendorOnPath, null), { path: tool, foundIn: "vendor" });
});

void test("findTool takes only the path the person set, when they set one", () => {
  const roots = rootsIn("configured");
  plantTool(join(roots.pathDirs[0] ?? "", "madeup"), "madeup 1.2.0");
  const chosen = plantTool(join(root, "configured", "elsewhere", "madeup"), "madeup 3.0.0");
  assert.deepEqual(findTool(SPEC, roots, chosen), { path: chosen, foundIn: "configured" });
  assert.equal(findTool(SPEC, roots, join(root, "configured", "nowhere", "madeup")), null);
});

void test("findTool takes no saved path that is not absolute, which a run would start elsewhere", () => {
  const roots = rootsIn("relative");
  const chosen = plantTool(join(root, "relative", "elsewhere", "madeup"), "madeup 3.0.0");
  assert.equal(findTool(SPEC, roots, relative(process.cwd(), chosen)), null);
});

void test("findTool skips folders and files that do not run", () => {
  const roots = rootsIn("not-runnable");
  mkdirSync(join(roots.pathDirs[0] ?? "", "madeup"));
  const plain = join(roots.home, ".madeup", "bin", "madeup");
  mkdirSync(dirname(plain), { recursive: true });
  writeFileSync(plain, "not a program\n");
  chmodSync(plain, 0o644);
  assert.equal(findTool(SPEC, roots, null), null);
});

void test("hasDesktopApp sees the vendor's app in any of the application folders", () => {
  const roots = rootsIn("desktop-app");
  assert.equal(hasDesktopApp(SPEC, roots), false);
  mkdirSync(join(roots.appDirs[0] ?? "", "Madeup.app", "Contents"), { recursive: true });
  assert.equal(hasDesktopApp(SPEC, roots), true);
});

void test("parseToolVersion takes the first version number a tool prints", () => {
  assert.equal(parseToolVersion("codex-cli 0.174.0\n"), "0.174.0");
  assert.equal(parseToolVersion("2.4.5 (Claude Code)"), "2.4.5");
  assert.equal(parseToolVersion("opencode v1.14.2-beta.3"), "1.14.2-beta.3");
  assert.equal(parseToolVersion("no number here"), "");
});

void test("readToolVersion runs the tool with --version and reads its version", async () => {
  const tool = plantTool(join(root, "version", "madeup"), "madeup 4.5.6");
  assert.deepEqual(await readToolVersion(tool, { PATH: "/usr/bin:/bin" }), {
    kind: "ok",
    version: "4.5.6",
  });
  const broken = join(root, "version", "broken");
  writeFileSync(broken, "#!/bin/sh\nexit 3\n");
  chmodSync(broken, 0o755);
  assert.deepEqual(await readToolVersion(broken, { PATH: "/usr/bin:/bin" }), { kind: "error" });
  assert.deepEqual(await readToolVersion(join(root, "version", "gone"), { PATH: "" }), {
    kind: "missing",
  });
});

void test("searchRoots reads the PATH and the Mac's application folders", () => {
  assert.deepEqual(
    searchRoots({
      path: "/opt/homebrew/bin::/usr/bin",
      home: "/Users/maya",
      providerRoot: undefined,
      platform: "darwin",
    }),
    {
      pathDirs: ["/opt/homebrew/bin", "/usr/bin"],
      home: "/Users/maya",
      appDirs: ["/Applications", "/Users/maya/Applications"],
      platform: "darwin",
    },
  );
});

void test("searchRoots skips PATH folders that are not absolute", () => {
  const darwin = { home: "/Users/maya", providerRoot: undefined, platform: "darwin" } as const;
  const posix = searchRoots({ ...darwin, path: "/opt/homebrew/bin:.:bin:/usr/bin" });
  assert.deepEqual(posix.pathDirs, ["/opt/homebrew/bin", "/usr/bin"]);
  const windows = { home: "C:\\Users\\maya", providerRoot: undefined, platform: "win32" } as const;
  const win = searchRoots({ ...windows, path: "C:\\tools;.;bin;D:\\bin" });
  assert.deepEqual(win.pathDirs, ["C:\\tools", "D:\\bin"]);
  const quoted = searchRoots({
    ...windows,
    path: '"C:\\Program Files\\Tools";"bin";"C:\\Windows\\System32"',
  });
  assert.deepEqual(quoted.pathDirs, ["C:\\Program Files\\Tools", "C:\\Windows\\System32"]);
});

void test("searchRoots looks only inside a test's folder when the test names one", () => {
  assert.deepEqual(
    searchRoots({
      path: "/usr/bin",
      home: "/Users/maya",
      providerRoot: "/tmp/p",
      platform: "darwin",
    }),
    {
      pathDirs: ["/tmp/p/bin"],
      home: "/tmp/p/home",
      appDirs: ["/tmp/p/Applications"],
      platform: "darwin",
    },
  );
});

void test("pathOf reads the PATH under the name Windows gives it, such as Path", () => {
  assert.equal(pathOf({ Path: "C:\\tools;C:\\bin" }, "win32"), "C:\\tools;C:\\bin");
  assert.equal(pathOf({ PATH: "/usr/bin" }, "darwin"), "/usr/bin");
  assert.equal(pathOf({ Path: "/usr/bin" }, "darwin"), "");
});

void test("findTool takes a tool's .exe before its .cmd on Windows, which runs only in a shell", () => {
  const roots = { ...rootsIn("windows"), platform: "win32" } as const;
  const bin = roots.pathDirs[0] ?? "";
  plantTool(join(bin, "madeup.cmd"), "madeup 1.0.0");
  const exe = plantTool(join(bin, "madeup.exe"), "madeup 1.0.0");
  assert.deepEqual(findTool(SPEC, roots, null), { path: exe, foundIn: "path" });
});

void test("Pi on Windows launches npm's CLI with Node and never executes a command file", () => {
  const roots = { ...rootsIn("windows-pi"), platform: "win32" } as const;
  const bin = roots.pathDirs[0] ?? "";
  plantTool(join(bin, "pi.cmd"), "1.10.0");
  const spec = { ...SPEC, binaries: ["pi"] };
  assert.equal(piInstallation(spec, roots), undefined);
  const node = plantTool(join(bin, "node.exe"), "24.0.0");
  const cli = plantTool(
    join(bin, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"),
    "1.10.0",
  );
  assert.deepEqual(piInstallation(spec, roots), { program: node, cli, path: bin });
});

void test("Windows reads a custom OpenCode data folder regardless of variable casing", async () => {
  const { dataHomeOf } = await import("../../src/main/provider-find.ts");
  const env = { Xdg_Data_Home: "C:\\sample" };
  assert.equal(dataHomeOf(env, "win32"), "C:\\sample");
  assert.equal(dataHomeOf(env, "darwin"), undefined);
  assert.equal(dataHomeOf({ XDG_DATA_HOME: "/sample" }, "linux"), "/sample");
});

void test("findTool starts the program behind npm's command file on Windows, with no shell", () => {
  const roots = { ...rootsIn("windows-npm"), platform: "win32" } as const;
  const bin = roots.pathDirs[0] ?? "";
  const program = plantTool(join(bin, "node_modules", "madeup.exe"), "madeup 1.0.0");
  const start = ["@ECHO off", "GOTO start", ":find_dp0", "SET dp0=%~dp0", "EXIT /b", ":start"];
  const run = ["SETLOCAL", "CALL :find_dp0", '"%dp0%\\node_modules\\madeup.exe"   %*', ""];
  writeFileSync(join(bin, "madeup.cmd"), [...start, ...run].join("\r\n"));
  assert.deepEqual(findTool(SPEC, roots, null), { path: program, foundIn: "path" });
  // A command file whose program is gone is still the tool Settings reports as failing.
  rmSync(program);
  assert.deepEqual(findTool(SPEC, roots, null), { path: join(bin, "madeup.cmd"), foundIn: "path" });
});

void test("on Windows, a command file nothing can start gives way to a program found after it", () => {
  const base = rootsIn("windows-stale");
  const localAppData = join(base.home, "AppData", "Local");
  const later = join(base.home, "later");
  const pathDirs = [...base.pathDirs, later];
  const roots = { ...base, pathDirs, localAppData, platform: "win32" } as const;
  const spec = { ...SPEC, windowsDirs: ["Programs/Madeup/bin"] };
  const stale = plantTool(join(roots.pathDirs[0] ?? "", "madeup.cmd"), "madeup 1.0.0");
  assert.deepEqual(findTool(spec, roots, null), { path: stale, foundIn: "path" });
  const vendor = plantTool(join(localAppData, "Programs/Madeup/bin/madeup.exe"), "madeup 2.0.0");
  assert.deepEqual(findTool(spec, roots, null), { path: vendor, foundIn: "vendor" });
  const onPath = plantTool(join(later, "madeup.exe"), "madeup 2.0.0");
  assert.deepEqual(findTool(spec, roots, null), { path: onPath, foundIn: "path" });
});

void test("Pi's command file, which starts through Node, stays ahead of another program named pi", () => {
  const base = rootsIn("windows-pi-later");
  const later = join(base.home, "later");
  const roots = { ...base, pathDirs: [...base.pathDirs, later], platform: "win32" } as const;
  const bin = roots.pathDirs[0] ?? "";
  plantTool(join(bin, "pi.cmd"), "1.10.0");
  const node = plantTool(join(bin, "node.exe"), "24.0.0");
  const cli = plantTool(
    join(bin, "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"),
    "1.10.0",
  );
  plantTool(join(later, "pi.exe"), "another program");
  const path = roots.pathDirs.join(";");
  assert.deepEqual(piInstallation(PROVIDERS.pi, roots), { program: node, cli, path });
});

void test("a path the person saved counts on Windows only when it names an .exe", () => {
  const roots = { ...rootsIn("windows-saved"), platform: "win32" } as const;
  const saved = plantTool(join(root, "saved", "codex.cmd"), "codex 1.0.0");
  assert.equal(findTool(SPEC, roots, saved), null);
  const program = plantTool(join(root, "saved", "codex.EXE"), "codex 1.0.0");
  assert.deepEqual(findTool(SPEC, roots, program), { path: program, foundIn: "configured" });
});

void test("findTool looks in the folder a vendor's Windows script installs to", () => {
  const base = rootsIn("windows-vendor");
  const localAppData = join(base.home, "AppData", "Local");
  const roots = { ...base, localAppData, platform: "win32" } as const;
  const spec = { ...SPEC, windowsDirs: ["Programs/Madeup/bin"] };
  const exe = plantTool(join(localAppData, "Programs/Madeup/bin/madeup.exe"), "madeup 1.0.0");
  assert.deepEqual(findTool(spec, roots, null), { path: exe, foundIn: "vendor" });
  assert.equal(findTool(spec, { ...roots, platform: "darwin" }, null), null);
});

void test("searchRoots reads Windows' folder for programs, and a test's own in a test", () => {
  const input = { path: "", home: "C:\\Users\\maya", platform: "win32" } as const;
  const localAppData = "C:\\Users\\maya\\AppData\\Local";
  const own = searchRoots({ ...input, providerRoot: undefined, localAppData });
  assert.equal(own.localAppData, localAppData);
  const inTest = searchRoots({ ...input, providerRoot: "/example/root", localAppData });
  assert.equal(inTest.localAppData, join("/example/root", "AppData", "Local"));
});
