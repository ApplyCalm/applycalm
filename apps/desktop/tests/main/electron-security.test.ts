// Verifies Electron webPreferences across every shipped window and embedded view (ENGINEERING §5;
// CHECKS.md "Electron settings"): sandbox on, context isolation on, and Node integration off.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

function workspaceSourceDirs(): string[] {
  const dirs: string[] = [];
  for (const parent of ["apps", "packages"]) {
    const base = join(ROOT, parent);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      const src = join(base, entry.name, "src");
      if (entry.isDirectory() && existsSync(src)) dirs.push(src);
    }
  }
  return dirs;
}

function sourceFiles(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const full = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(full));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) found.push(full);
  }
  return found;
}

/** Strips line and block comments so regex checks only inspect executable source. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function matchingClose(source: string, open: number): number {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "(") depth += 1;
    else if (source[i] === ")") depth -= 1;
    if (depth === 0) return i;
  }
  return open;
}

interface SurfaceCall {
  readonly kind: string;
  readonly body: string;
}

/** Extracts each `new BrowserWindow(...)` or `new WebContentsView(...)` call block. */
function surfaceCalls(source: string): SurfaceCall[] {
  const calls: SurfaceCall[] = [];
  const pattern = /\bnew\s+(BrowserWindow|WebContentsView)\s*\(/g;
  for (const match of source.matchAll(pattern)) {
    const kind = match[1];
    if (kind === undefined || match.index === undefined) continue;
    const open = match.index + match[0].length - 1;
    const end = matchingClose(source, open);
    calls.push({ kind, body: source.slice(open + 1, end).trim() });
  }
  return calls;
}

function assertSurfaceGuarded(file: string, call: SurfaceCall): void {
  // Adopted child tabs pass Electron's own options object straight to WebContentsView.
  if (call.kind === "WebContentsView" && /^\w+$/.test(call.body)) return;
  assert.match(call.body, /\bsandbox\s*:\s*true\b/, `${file}: missing sandbox: true`);
  if (/\bjavascript\s*:\s*false\b/.test(call.body)) return;
  assert.match(
    call.body,
    /\bcontextIsolation\s*:\s*true\b/,
    `${file}: missing contextIsolation: true`,
  );
  assert.match(
    call.body,
    /\bnodeIntegration\s*:\s*false\b/,
    `${file}: missing nodeIntegration: false`,
  );
}

const UNSAFE_FLAGS = [
  /\bnodeIntegration\s*:\s*true\b/,
  /\bnodeIntegrationInWorker\s*:\s*true\b/,
  /\bcontextIsolation\s*:\s*false\b/,
  /\bsandbox\s*:\s*false\b/,
  /\bwebSecurity\s*:\s*false\b/,
  /\ballowRunningInsecureContent\s*:\s*true\b/,
  /\bexperimentalFeatures\s*:\s*true\b/,
  /\benableBlinkFeatures\s*:/,
  /\bwebviewTag\s*:\s*true\b/,
];

const IN_FRAMES = "nodeIntegrationInSubFrames";
const SITE_TABS = join("packages", "browser-engine", "src", "site-tab.ts");
const LOCKS = ["sandbox: true", "contextIsolation: true", "nodeIntegration: false"];

/**
 * What is wrong with how `code`, the source of `file`, names the setting that runs a preload script
 * in a page's frames. The owner allowed it on 2026-12-24 in one place alone: the preferences every
 * tab of a site gets, which must hold the three locks beside it.
 */
function inFramesFault(file: string, code: string): string | undefined {
  const named = code.split(IN_FRAMES).length - 1;
  if (named === 0) return undefined;
  if (file !== SITE_TABS) return "only a site's tab may run a script in its frames";
  if (named > 1) return "one place alone may name it";
  const opening = /^const everyTab = [^;]*?=> \(/m.exec(code);
  if (opening === null) return "everyTab holds the preferences of a site's tab";
  const open = opening.index + opening[0].length - 1;
  const own = code.slice(open, matchingClose(code, open));
  // What is spread into the preferences after a lock could undo it.
  const last = own.slice(own.lastIndexOf("...") + 1).split("\n");
  const missing = [`${IN_FRAMES}: true`, ...LOCKS].filter((each) => !last.includes(`  ${each},`));
  return missing.length === 0 ? undefined : `everyTab lacks ${missing.join(", ")}`;
}

void test("only a site's tab, with every lock on, runs the app's script in its frames", () => {
  for (const file of workspaceSourceDirs().flatMap(sourceFiles)) {
    const code = stripComments(readFileSync(file, "utf8"));
    assert.equal(inFramesFault(relative(ROOT, file), code), undefined, file);
  }
});

/** A source whose tabs of sites have the preferences `lines`. */
const tabsWith = (...lines: readonly string[]) =>
  `const everyTab = ({ reader }: Options) => ({\n${lines.map((each) => `  ${each},\n`).join("")}});`;

void test("the exception for a site's frames covers nothing else", () => {
  const spread = "...(reader === undefined ? {} : { preload: reader })";
  const setting = `${IN_FRAMES}: true`;
  const good = tabsWith(spread, setting, ...LOCKS);
  assert.equal(inFramesFault(SITE_TABS, good), undefined);
  for (const lock of LOCKS) {
    const others = LOCKS.filter((each) => each !== lock);
    const without = tabsWith(spread, setting, ...others);
    assert.equal(inFramesFault(SITE_TABS, without), `everyTab lacks ${lock}`);
    // The view that spreads them has the lock, and a popup has only these.
    const elsewhere = `${without}\nconst view = () => ({\n  ...everyTab(options),\n  ${lock},\n});`;
    assert.equal(inFramesFault(SITE_TABS, elsewhere), `everyTab lacks ${lock}`);
    const undone = tabsWith(setting, ...others, lock, spread);
    assert.match(inFramesFault(SITE_TABS, undone) ?? "", /^everyTab lacks /);
  }
  const main = join("apps", "desktop", "src", "main", "main.ts");
  const shared = join("packages", "browser-engine", "src", "preload.ts");
  for (const [file, code] of [
    [main, `new BrowserWindow({ webPreferences: { ${setting}, ${LOCKS.join(", ")} } });`],
    [main, good],
    [shared, good],
    [shared, `preferences["${IN_FRAMES}"] = on;`],
    [SITE_TABS, `${good}\nconst other = { ${setting}, ${LOCKS.join(", ")} };`],
    [SITE_TABS, `export ${good}`],
    [SITE_TABS, `const other = {\n  ${setting},\n  ${LOCKS.join(",\n  ")},\n};`],
  ] as const)
    assert.notEqual(inFramesFault(file, code), undefined, `${file}: ${code}`);
});

void test("no shipped source file weakens Electron security preferences", () => {
  const dirs = workspaceSourceDirs();
  assert.ok(dirs.length >= 6);
  for (const file of dirs.flatMap(sourceFiles)) {
    const code = stripComments(readFileSync(file, "utf8"));
    for (const pattern of UNSAFE_FLAGS) {
      assert.equal(pattern.test(code), false, `${file} matches unsafe Electron flag ${pattern}`);
    }
  }
});

void test("every shipped BrowserWindow and WebContentsView turns on the required guards", () => {
  let inspected = 0;
  for (const file of workspaceSourceDirs().flatMap(sourceFiles)) {
    const code = stripComments(readFileSync(file, "utf8"));
    for (const call of surfaceCalls(code)) {
      inspected += 1;
      assertSurfaceGuarded(file, call);
    }
  }
  assert.ok(inspected >= 4, `expected at least 4 Electron surfaces, saw ${inspected}`);
});
