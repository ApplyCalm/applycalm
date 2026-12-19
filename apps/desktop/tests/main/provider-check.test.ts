import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { ProviderEntry } from "../../src/main/provider-catalog.ts";
import { checkProvider, installProvider, providerInstalls } from "../../src/main/provider-check.ts";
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
/** A signal no test stops. */
const OPEN = new AbortController().signal;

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

const INSTALLS_MADEUP = [
  "cat <<'SCRIPT'",
  'mkdir -p "$HOME/.madeup/bin"',
  "printf '#!/bin/sh\\necho madeup 2.0.1\\n' > \"$HOME/.madeup/bin/madeup\"",
  'chmod 755 "$HOME/.madeup/bin/madeup"',
  "SCRIPT",
];

void test("installProvider runs the vendor's script and finds the tool it put in place", async () => {
  const roots = rootsIn("install");
  // A made-up curl that prints an install script, so no test reaches the network.
  plant(join(roots.pathDirs[0] ?? "", "curl"), INSTALLS_MADEUP.join("\n"));
  const result = await installProvider(ENTRY, roots, ENV, OPEN);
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
  assert.deepEqual(await installProvider(ENTRY, roots, ENV, OPEN), { kind: "failed" });
});

void test("a provider whose vendor has no script for this system cannot be installed", async () => {
  const roots = { ...rootsIn("no-windows-script"), platform: "win32" as const };
  const entry = { ...ENTRY, install: { posix: ENTRY.install?.posix ?? "", windows: null } };
  assert.equal((await checkProvider(entry, roots, ENV, null)).installable, false);
  assert.deepEqual(await installProvider(entry, roots, ENV, OPEN), { kind: "failed" });
});

void test("installProvider refuses a provider that has no install script", async () => {
  const roots = rootsIn("install-none");
  assert.deepEqual(await installProvider({ ...ENTRY, install: null }, roots, ENV, OPEN), {
    kind: "failed",
  });
});

void test("a second Install of a provider already installing gets that answer, and the script runs once", async () => {
  const roots = rootsIn("install-twice");
  const runs = join(root, "install-twice", "runs");
  plant(
    join(roots.pathDirs[0] ?? "", "curl"),
    [`echo run >> ${JSON.stringify(runs)}`, ...INSTALLS_MADEUP].join("\n"),
  );
  const installs = providerInstalls(roots, ENV, OPEN);
  const [first, second] = await Promise.all([installs.install(ENTRY), installs.install(ENTRY)]);
  assert.equal(first.kind, "installed");
  assert.deepEqual(second, first);
  assert.equal(readFileSync(runs, "utf8"), "run\n");
});

/** Resolves once `done` answers true, checking again each time the event loop is free. */
async function until(done: () => boolean): Promise<void> {
  while (!done()) await setImmediate();
}

function isGone(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return true;
    throw error;
  }
}

void test("a stopped install ends at once, and so does every program its script started", async () => {
  const roots = rootsIn("install-stopped");
  const pidFile = join(root, "install-stopped", "curl-pid");
  // A made-up curl that never ends, as a download that hangs.
  plant(
    join(roots.pathDirs[0] ?? "", "curl"),
    `echo $$ > ${JSON.stringify(`${pidFile}.part`)} && mv ${JSON.stringify(`${pidFile}.part`)} ${JSON.stringify(pidFile)}\nexec sleep 30`,
  );
  const stop = new AbortController();
  const installing = installProvider(ENTRY, roots, ENV, stop.signal);
  await until(() => existsSync(pidFile));
  stop.abort();
  assert.deepEqual(await installing, { kind: "failed" });
  const pid = Number(readFileSync(pidFile, "utf8").trim());
  await until(() => isGone(pid));
});

void test("Cancel ends a running install at once, with every program its script started", async () => {
  const roots = rootsIn("install-cancelled");
  const pidFile = join(root, "install-cancelled", "curl-pid");
  plant(
    join(roots.pathDirs[0] ?? "", "curl"),
    `echo $$ > ${JSON.stringify(`${pidFile}.part`)} && mv ${JSON.stringify(`${pidFile}.part`)} ${JSON.stringify(pidFile)}\nexec sleep 30`,
  );
  const installs = providerInstalls(roots, ENV, OPEN);
  const installing = installs.install(ENTRY);
  await until(() => existsSync(pidFile));
  installs.cancel(ENTRY.id);
  assert.deepEqual(await installing, { kind: "cancelled" });
  const pid = Number(readFileSync(pidFile, "utf8").trim());
  await until(() => isGone(pid));
});

void test("an install stopped by its closed window answers failed, not cancelled", async () => {
  const roots = rootsIn("install-closed");
  const pidFile = join(root, "install-closed", "curl-pid");
  plant(
    join(roots.pathDirs[0] ?? "", "curl"),
    `echo $$ > ${JSON.stringify(pidFile)}\nexec sleep 30`,
  );
  const closed = new AbortController();
  const installing = providerInstalls(roots, ENV, closed.signal).install(ENTRY);
  await until(() => existsSync(pidFile));
  closed.abort();
  assert.deepEqual(await installing, { kind: "failed" });
});

void test("an Install pressed just after a Cancel runs the script anew", async () => {
  const roots = rootsIn("install-again");
  const bin = roots.pathDirs[0] ?? "";
  const first = JSON.stringify(join(root, "install-again", "first"));
  const tool = JSON.stringify(join(bin, "madeup"));
  // A made-up curl whose first run waits to be ended and whose next run puts the tool in place.
  plant(
    join(bin, "curl"),
    [
      `if [ ! -e ${first} ]; then : > ${first}; exec sleep 30; fi`,
      `printf '#!/bin/sh\\necho "madeup 1.14.2"\\n' > ${tool} && chmod 755 ${tool}`,
    ].join("\n"),
  );
  const installs = providerInstalls(roots, ENV, OPEN);
  const cancelled = installs.install(ENTRY);
  await until(() => existsSync(join(root, "install-again", "first")));
  // No await between the Cancel and the Install, so the cancelled run has not answered yet.
  installs.cancel(ENTRY.id);
  const again = installs.install(ENTRY);
  assert.deepEqual(await cancelled, { kind: "cancelled" });
  assert.equal((await again).kind, "installed");
});

/** A provider whose vendor serves its script at another address, so its curl waits on its own cue. */
const OTHER: ProviderEntry = {
  ...ENTRY,
  id: "kiro",
  binaries: ["other"],
  install: { posix: "curl -fsSL https://example.invalid/other.sh | bash", windows: "" },
};

void test("a Cancel of an install waiting its turn answers at once, and its script never runs", async () => {
  const roots = rootsIn("install-queued");
  const runs = join(root, "install-queued", "runs");
  const cues = join(root, "install-queued", "cues");
  mkdirSync(cues);
  plant(
    join(roots.pathDirs[0] ?? "", "curl"),
    [
      `echo "$2" >> ${JSON.stringify(runs)}`,
      'case "$2" in *other*) cue=other ;; *) cue=main ;; esac',
      `while [ ! -e ${JSON.stringify(cues)}/"$cue" ]; do sleep 0.05; done`,
    ].join("\n"),
  );
  const lines = () => (existsSync(runs) ? readFileSync(runs, "utf8").trim().split("\n") : []);
  const installs = providerInstalls(roots, ENV, OPEN);
  let mainEnded = false;
  const main = installs.install(ENTRY).finally(() => {
    mainEnded = true;
  });
  await until(() => lines().length === 1);
  const queued = installs.install(OTHER);
  installs.cancel(OTHER.id);
  assert.deepEqual(await queued, { kind: "cancelled" });
  assert.equal(mainEnded, false);
  // A new Install after the Cancel runs anew, and a second press joins it, not the cancelled one.
  const again = installs.install(OTHER);
  writeFileSync(join(cues, "main"), "");
  assert.deepEqual(await main, { kind: "failed" });
  await until(() => lines().length === 2);
  const joined = installs.install(OTHER);
  writeFileSync(join(cues, "other"), "");
  assert.deepEqual(await joined, await again);
  assert.deepEqual(lines(), [
    "https://example.invalid/install.sh",
    "https://example.invalid/other.sh",
  ]);
});

/** The state `ps` gives a process, read without handing the event loop a turn. */
function stateOf(pid: number): string {
  return spawnSync("ps", ["-o", "stat=", "-p", String(pid)], { encoding: "utf8" }).stdout.trim();
}

/**
 * Holds the event loop, with no await, until the script `pid` has ended and waits to be reaped. A
 * loop with no await cannot be ended by the runner's limit, so it fails by itself instead of hanging.
 */
function holdUntilUnreaped(pid: number): void {
  const limit = Date.now() + 30_000;
  while (!stateOf(pid).startsWith("Z")) assert.ok(Date.now() < limit, "the script did not end");
}

/** Writes the pid of the shell that runs a made-up curl, the script's first program, to `file`. */
const namesItsShell = (file: string) =>
  `echo $PPID > ${JSON.stringify(`${file}.part`)} && mv ${JSON.stringify(`${file}.part`)} ${JSON.stringify(file)}`;

// On a Mac, a stop of a group whose script has ended but is not yet reaped meets EPERM. Linux
// lets the stop reach it, so the test guards the stop only on a Mac.
void test("a stop that comes as the install script ends, before it is reaped, does not throw", async () => {
  const roots = rootsIn("install-ending");
  const pidFile = join(root, "install-ending", "script-pid");
  // A made-up curl that names its shell and downloads nothing.
  plant(join(roots.pathDirs[0] ?? "", "curl"), namesItsShell(pidFile));
  const stop = new AbortController();
  const thrown: unknown[] = [];
  const keep = (error: unknown) => void thrown.push(error);
  process.on("uncaughtException", keep);
  try {
    const installing = installProvider(ENTRY, roots, ENV, stop.signal);
    // No await until the stop, so the script has ended and waits to be reaped.
    const limit = Date.now() + 30_000;
    while (!existsSync(pidFile)) assert.ok(Date.now() < limit, "the made-up script did not start");
    holdUntilUnreaped(Number(readFileSync(pidFile, "utf8").trim()));
    stop.abort();
    assert.deepEqual(await installing, { kind: "failed" });
    await setImmediate();
  } finally {
    process.off("uncaughtException", keep);
  }
  assert.deepEqual(thrown, []);
});

// The script ended well, so the look for the tool, not the Cancel, says how the install went.
void test("a Cancel that comes as a script that put the tool in place ends answers installed", async () => {
  const roots = rootsIn("install-ending-well");
  const bin = roots.pathDirs[0] ?? "";
  const pidFile = join(root, "install-ending-well", "script-pid");
  const cue = join(root, "install-ending-well", "cue");
  const tool = JSON.stringify(join(bin, "madeup"));
  // A made-up curl that puts the tool in place, names its shell, and ends once the test says so.
  plant(
    join(bin, "curl"),
    [
      `printf '#!/bin/sh\\necho "madeup 1.14.2"\\n' > ${tool} && chmod 755 ${tool}`,
      namesItsShell(pidFile),
      `while [ ! -e ${JSON.stringify(cue)} ]; do sleep 0.05; done`,
    ].join("\n"),
  );
  const installs = providerInstalls(roots, ENV, OPEN);
  const answer = installs.install(ENTRY);
  await until(() => existsSync(pidFile));
  writeFileSync(cue, "");
  // No await from the cue to the Cancel, so the script has ended well before the Cancel comes.
  holdUntilUnreaped(Number(readFileSync(pidFile, "utf8").trim()));
  installs.cancel(ENTRY.id);
  assert.equal((await answer).kind, "installed");
});

void test("provider checks and installs receive none of the Pi keys", async () => {
  const roots = rootsIn("provider-no-keys");
  const bin = roots.pathDirs[0] ?? "";
  const env = {
    ...ENV,
    OPENAI_API_KEY: "sample",
    ANTHROPIC_API_KEY: "other",
    MISTRAL_API_KEY: "third",
  };
  const clean = 'test -z "$OPENAI_API_KEY$MISTRAL_API_KEY$ANTHROPIC_API_KEY"';
  plant(join(bin, "madeup"), clean + ' && echo "1.2.3"');
  assert.equal((await checkProvider(ENTRY, roots, env, null)).version, "1.2.3");
  const install = { posix: clean, windows: null };
  assert.equal((await installProvider({ ...ENTRY, install }, roots, env, OPEN)).kind, "installed");
});

void test("checking the Pi version passes no credentials or personal Pi settings", async () => {
  const roots = rootsIn("pi-version");
  const isolated = 'test -n "$HOME" && test "$HOME" = "$USERPROFILE" && test "$HOME" -ef .';
  plant(
    join(roots.pathDirs[0] ?? "", "madeup"),
    isolated +
      ' && test -z "$OPENAI_API_KEY$MISTRAL_API_KEY$ANTHROPIC_API_KEY$PI_CODING_AGENT_DIR" && echo "1.10.0"',
  );
  const env = {
    ...ENV,
    OPENAI_API_KEY: "sample",
    MISTRAL_API_KEY: "other",
    ANTHROPIC_API_KEY: "third",
    PI_CODING_AGENT_DIR: "personal",
  };
  const result = await checkProvider({ ...ENTRY, id: "pi" }, roots, env, null);
  assert.equal(result.version, "1.10.0");
});

void test("a version check keeps custom credentials out of other providers and mise offline", async () => {
  const roots = rootsIn("private-version");
  const env = { ...ENV, CUSTOM_PROVIDER_VALUE: "fixture", CODEX_HOME: "sample" };
  plant(
    join(roots.pathDirs[0] ?? "", "madeup"),
    'test -z "$CUSTOM_PROVIDER_VALUE$CODEX_HOME" && test "$MISE_OFFLINE" = 1 && echo 2.1.4',
  );
  assert.equal((await checkProvider(ENTRY, roots, env, null)).version, "2.1.4");
});

void test("a version manager finds its tools outside the default folders", async () => {
  const roots = rootsIn("version-manager");
  const env = {
    ...ENV,
    ASDF_DATA_DIR: "asdf",
    MISE_DATA_DIR: "mise",
    VOLTA_HOME: "volta",
    XDG_DATA_HOME: "xdg",
    XDG_CONFIG_HOME: "config",
    XDG_CACHE_HOME: "cache",
    MISE_CONFIG_DIR: "profiles",
    LANG: "C",
    PathExt: ".EXE",
    ComSpec: "cmd",
    ProgramData: "data",
    ProgramFiles: "files",
    WINDIR: "os",
    HOMEDRIVE: "C:",
    HOMEPATH: "home",
  };
  plant(
    join(roots.pathDirs[0] ?? "", "madeup"),
    'test "$ASDF_DATA_DIR:$MISE_DATA_DIR:$VOLTA_HOME:$XDG_DATA_HOME" = asdf:mise:volta:xdg && test "$XDG_CONFIG_HOME:$XDG_CACHE_HOME:$MISE_CONFIG_DIR:$LANG" = config:cache:profiles:C && test "$PathExt:$ComSpec:$ProgramData:$ProgramFiles:$WINDIR:$HOMEDRIVE:$HOMEPATH" = .EXE:cmd:data:files:os:C::home && echo 2.1.4',
  );
  assert.equal((await checkProvider(ENTRY, roots, env, null)).version, "2.1.4");
});

for (const id of ["codex", "claude"] as const)
  void test(
    id + " installation keeps account variables out of the script and its version check",
    async () => {
      const roots = rootsIn("installer-" + id);
      const bin = roots.pathDirs[0] ?? "";
      const env = {
        ...ENV,
        CODEX_HOME: "/sample/codex",
        LC_CTYPE: "UTF-8",
        CUSTOM_PROVIDER_VALUE: "fixture",
        SHELL: "/bin/sh",
        XDG_DATA_HOME: "tools",
      };
      const clean = 'test -z "$CUSTOM_PROVIDER_VALUE$CODEX_HOME"';
      const setup =
        id === "codex"
          ? 'test -z "$CUSTOM_PROVIDER_VALUE" && test "$CODEX_HOME" = /sample/codex'
          : clean;
      const install = {
        posix: setup + ' && test "$SHELL:$XDG_DATA_HOME" = /bin/sh:tools',
        windows: null,
      };
      const verify = clean + ' && test "$MISE_OFFLINE:$LC_CTYPE" = 1:UTF-8 && echo 2.1.4';
      plant(join(bin, "madeup"), verify);
      const result = await installProvider({ ...ENTRY, id, install }, roots, env, OPEN);
      assert.equal(result.kind, "installed");
      assert.equal(env.CUSTOM_PROVIDER_VALUE, "fixture");
    },
  );
