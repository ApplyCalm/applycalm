import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import type { ProviderEntry } from "../../src/main/provider-catalog.ts";
import { checkProvider, installProvider } from "../../src/main/provider-check.ts";
import type { SearchRoots } from "../../src/main/provider-find.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-provider-check-"));
after(() => rmSync(root, { recursive: true, force: true }));

function plant(path: string, body: string): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

function rootsIn(name: string): SearchRoots {
  const base = join(root, name);
  for (const dir of ["bin", "home", "Applications"])
    mkdirSync(join(base, dir), { recursive: true });
  return {
    pathDirs: [join(base, "bin")],
    home: join(base, "home"),
    appDirs: [join(base, "Applications")],
    platform: "darwin",
  };
}

const ENTRY: ProviderEntry = {
  id: "opencode",
  binaries: ["madeup"],
  vendorDirs: [".madeup/bin"],
  desktopApps: ["Madeup.app"],
  desktopClis: () => [],
  install: {
    posix: "curl -fsSL https://example.invalid/install.sh | bash",
    windows: "irm https://example.invalid/install.ps1 | iex",
  },
  guide: "https://example.invalid/guide",
};

const ENV = { PATH: "/usr/bin:/bin" };

void test("checkProvider reports a missing tool, and whether the desktop app is there", async () => {
  const roots = rootsIn("missing");
  assert.deepEqual(await checkProvider(ENTRY, roots, ENV, null), {
    id: "opencode",
    state: "missing",
    version: "",
    binaryPath: null,
    foundIn: null,
    desktopApp: false,
    installable: true,
  });
  mkdirSync(join(roots.appDirs[0] ?? "", "Madeup.app"));
  const withApp = await checkProvider({ ...ENTRY, install: null }, roots, ENV, null);
  assert.equal(withApp.desktopApp, true);
  assert.equal(withApp.installable, false);
});

void test("checkProvider reads the version of a tool it finds, and an error when it fails", async () => {
  const roots = rootsIn("found");
  const tool = plant(join(roots.pathDirs[0] ?? "", "madeup"), 'echo "madeup 1.14.2"');
  const found = await checkProvider(ENTRY, roots, ENV, null);
  assert.deepEqual(
    {
      state: found.state,
      version: found.version,
      binaryPath: found.binaryPath,
      foundIn: found.foundIn,
    },
    { state: "found", version: "1.14.2", binaryPath: tool, foundIn: "path" },
  );
  plant(tool, "exit 4");
  const failing = await checkProvider(ENTRY, roots, ENV, null);
  assert.equal(failing.state, "error");
  assert.equal(failing.binaryPath, tool);
});

void test("installProvider runs the vendor's script and finds the tool it put in place", async () => {
  const roots = rootsIn("install");
  // A made-up curl that prints an install script, so no test reaches the network.
  plant(
    join(roots.pathDirs[0] ?? "", "curl"),
    [
      "cat <<'SCRIPT'",
      'mkdir -p "$HOME/.madeup/bin"',
      "printf '#!/bin/sh\\necho madeup 2.0.1\\n' > \"$HOME/.madeup/bin/madeup\"",
      'chmod 755 "$HOME/.madeup/bin/madeup"',
      "SCRIPT",
    ].join("\n"),
  );
  const result = await installProvider(ENTRY, roots, ENV);
  assert.equal(result.kind, "installed");
  if (result.kind !== "installed") return;
  assert.equal(result.overview.version, "2.0.1");
  assert.equal(result.overview.binaryPath, join(roots.home, ".madeup", "bin", "madeup"));
  assert.equal(result.overview.foundIn, "vendor");
});

void test("installProvider fails when the script ends well but put no tool in place", async () => {
  const roots = rootsIn("install-nothing");
  // curl | bash ends with bash's exit code, so a download that failed still exits 0.
  plant(join(roots.pathDirs[0] ?? "", "curl"), "exit 22");
  assert.deepEqual(await installProvider(ENTRY, roots, ENV), { kind: "failed" });
});

void test("a provider whose vendor has no script for this system cannot be installed", async () => {
  const roots = { ...rootsIn("no-windows-script"), platform: "win32" as const };
  const entry = { ...ENTRY, install: { posix: ENTRY.install?.posix ?? "", windows: null } };
  assert.equal((await checkProvider(entry, roots, ENV, null)).installable, false);
  assert.deepEqual(await installProvider(entry, roots, ENV), { kind: "failed" });
});

void test("installProvider refuses a provider that has no install script", async () => {
  const roots = rootsIn("install-none");
  assert.deepEqual(await installProvider({ ...ENTRY, install: null }, roots, ENV), {
    kind: "failed",
  });
});
