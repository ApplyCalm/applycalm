// Who installed a tool, by its path: where its newest version is asked for, and what updates it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Installed, isBehind, lineOf, toolSource } from "../../src/main/tool-source.ts";

const tool = (id: Installed["id"], path: string, more: Partial<Installed> = {}): Installed => ({
  id,
  path,
  real: path,
  version: "1.0.0",
  platform: "darwin",
  claudeChannel: () => "latest",
  ...more,
});

/** The line that updates it, as a person can run it. */
const line = (installed: Installed) => {
  const command = toolSource(installed)?.command("9.8.7");
  return command && lineOf(command, installed.platform);
};

/** Where the newest version is asked for, and that line. */
const said = (installed: Installed) => {
  const source = toolSource(installed);
  return source && [source.address, line(installed)];
};

const NPM = "https://registry.npmjs.org";
const npm = (folder: string, name: string) =>
  `npm install -g --prefix ${folder} --allow-scripts=${name} ${name}@9.8.7`;

void test("a tool its vendor's script installed updates itself, at its own path", () => {
  const codex = "/Users/maya/.codex/packages/standalone/releases/1.0.0/codex";
  assert.deepEqual(said(tool("codex", "/Users/maya/.local/bin/codex", { real: codex })), [
    "https://releases.openai.com/codex/channels/latest",
    "/Users/maya/.local/bin/codex update",
  ]);
  const claude = {
    real: "/Users/maya/.local/share/claude/versions/2.1.0",
    claudeChannel: () => "stable" as const,
  };
  assert.deepEqual(said(tool("claude", "/Users/maya/.local/bin/claude", claude)), [
    "https://downloads.claude.ai/claude-code-releases/stable",
    "/Users/maya/.local/bin/claude update",
  ]);
  const opencode = "/Users/maya/.opencode/bin/opencode";
  assert.deepEqual(said(tool("opencode", opencode, { version: "2.4.0" })), [
    `${NPM}/@opencode%2Fcli/latest`,
    `${opencode} upgrade 9.8.7`,
  ]);
  assert.deepEqual(said(tool("opencode", opencode, { version: "1.4.0" })), [
    `${NPM}/opencode-ai/latest`,
    `${opencode} upgrade 9.8.7`,
  ]);
});

void test("a path with a space or a quote is one word of the command", () => {
  const real = "/x/packages/standalone/codex";
  assert.equal(
    line(tool("codex", "/Users/maya o'neil/codex", { real })),
    String.raw`'/Users/maya o'\''neil/codex' update`,
  );
  const path = String.raw`C:\Users\Maya Lane\.local\bin\claude.exe`;
  assert.equal(line(tool("claude", path, { platform: "win32" })), `& '${path}' update`);
});

void test("a package manager's tool updates through that package manager", () => {
  const pi = "@earendil-works/pi-coding-agent";
  for (const [real, command] of [
    [`/usr/local/lib/node_modules/${pi}/dist/cli.js`, npm("/usr/local", pi)],
    [
      `/Users/maya/.local/share/mise/installs/node/24.1.0/lib/node_modules/${pi}/dist/cli.js`,
      npm("/Users/maya/.local/share/mise/installs/node/24.1.0", pi),
    ],
    [`/Users/maya/.bun/install/global/node_modules/${pi}/dist/cli.js`, `bun add -g ${pi}@9.8.7`],
    ["/Users/maya/Library/pnpm/pi", `pnpm add -g ${pi}@9.8.7`],
  ] as const)
    assert.deepEqual(said(tool("pi", "/x/bin/pi", { real })), [
      `${NPM}/@earendil-works%2Fpi-coding-agent/latest`,
      command,
    ]);
  const windows = String.raw`C:\Users\maya\AppData\Roaming\npm\node_modules\@openai\codex\codex.exe`;
  // PowerShell takes a bare word that starts with an at sign for one of its variables.
  assert.equal(
    line(tool("codex", windows, { platform: "win32" })),
    String.raw`npm install -g --prefix C:\Users\maya\AppData\Roaming\npm --allow-scripts=@openai/codex '@openai/codex@9.8.7'`,
  );
  // Only Windows keeps the packages of the whole computer beside the programs.
  assert.equal(said(tool("codex", "/x/npm/node_modules/@openai/codex/bin/codex.js")), undefined);
  assert.equal(
    line(tool("codex", "/lib/node_modules/@openai/codex/bin/codex.js")),
    npm("/", "@openai/codex"),
  );
});

void test("Homebrew's tool is asked for at Homebrew, whose version can be older than npm's", () => {
  assert.deepEqual(
    said(
      tool("codex", "/opt/homebrew/bin/codex", { real: "/opt/homebrew/Caskroom/codex/1.0/codex" }),
    ),
    ["https://formulae.brew.sh/api/cask/codex.json", "/opt/homebrew/bin/brew upgrade --cask codex"],
  );
  const keg =
    "/opt/homebrew/Cellar/opencode/2.1.0/libexec/lib/node_modules/@opencode/cli/bin/opencode";
  assert.deepEqual(said(tool("opencode", "/opt/homebrew/bin/opencode", { real: keg })), [
    "https://formulae.brew.sh/api/formula/opencode.json",
    "/opt/homebrew/bin/brew upgrade opencode",
  ]);
  // A package that Homebrew's own Node installed is npm's.
  const node = "/opt/homebrew/Cellar/node@24/24.1.0/lib/node_modules/@openai/codex/bin/codex.js";
  assert.equal(
    line(tool("codex", "/opt/homebrew/bin/codex", { real: node })),
    npm("/opt/homebrew/Cellar/node@24/24.1.0", "@openai/codex"),
  );
});

void test("another program that Homebrew installed is not taken for the tool", () => {
  for (const real of [
    // A version manager starts each tool through a link to itself.
    "/opt/homebrew/Cellar/mise/2026.12.3/bin/mise",
    "/opt/homebrew/Cellar/volta/2.0.2/bin/volta-shim",
    "/opt/homebrew/Cellar/garden/1.0/libexec/lib/node_modules/@openai/codex/bin/codex.js",
    "/x/Cellar/codex;ls/1.0/codex",
  ])
    assert.equal(said(tool("codex", "/x/shims/codex", { real })), undefined, real);
  const windows = String.raw`C:\Users\maya\cellar\codex\1.0\codex.exe`;
  assert.equal(said(tool("codex", windows, { platform: "win32" })), undefined);
});

void test("a path that could end its quotes or its line gets no command", () => {
  for (const name of ["Maya\u2019s", "Maya's", "Maya\u201B"]) {
    const path = `C:\\Users\\${name}\\.local\\bin\\claude.exe`;
    assert.equal(line(tool("claude", path, { platform: "win32" })), undefined, name);
  }
  const real = "/x/claude/versions/2.1.0";
  assert.equal(line(tool("claude", "/Users/maya/a\nls/claude", { real })), undefined);
});

void test("nothing is asked for a tool whose installer ApplyCalm can't tell", () => {
  for (const [id, path] of [
    ["codex", "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"],
    ["codex", "/Users/maya/bin/codex"],
    ["codex", "/Users/maya/garden/node_modules/@openai/codex/bin/codex.js"],
    ["codex", "/nix/store/abc-codex/lib/node_modules/@openai/codex/bin/codex.js"],
    [
      "codex",
      "/x/mise/installs/npm-openai-codex/1.0.0/lib/node_modules/@openai/codex/bin/codex.js",
    ],
    ["claude", "/Users/maya/.local/bin/claude"],
    ["antigravity", "/Users/maya/.local/bin/agy"],
    ["grok", "/Users/maya/.grok/bin/grok"],
    ["kiro", "/Users/maya/.local/bin/kiro-cli"],
  ] as const)
    assert.equal(said(tool(id, path)), undefined, path);
  // A file that names no release says nothing of the newest one.
  const real = "/Users/maya/.local/share/claude/versions/2.1.0";
  assert.equal(
    said(tool("claude", "/x/claude", { real, claudeChannel: () => undefined })),
    undefined,
  );
});

const read = (id: Installed["id"], real: string, answer: string) =>
  toolSource(tool(id, "/x/tool", { real }))?.read(answer);

void test("each answer names its version, and an odd one names none", () => {
  const standalone = "/x/packages/standalone/codex";
  assert.equal(read("codex", standalone, '{"tag_name":"rust-v0.180.0"}'), "0.180.0");
  assert.equal(read("codex", standalone, '{"tag_name":"rust-v0.181.0-alpha.1"}'), undefined);
  const claude = "/x/claude/versions/2.1.0";
  assert.equal(read("claude", claude, "2.1.358\n"), "2.1.358");
  assert.equal(read("claude", claude, "<html>Sign in to this network</html>"), undefined);
  const byNpm = "/x/lib/node_modules/@openai/codex/bin/codex.js";
  assert.equal(read("codex", byNpm, '{"version":"0.180.0"}'), "0.180.0");
  assert.equal(read("codex", byNpm, '{"version":"0.180.0; ls"}'), undefined);
  assert.equal(read("codex", byNpm, "{"), undefined);
  assert.equal(
    read("codex", "/x/Cellar/codex/1.0/codex", '{"versions":{"stable":"0.9.0"}}'),
    "0.9.0",
  );
  assert.equal(read("codex", "/x/Caskroom/codex/1.0/codex", '{"version":"0.9.0,abc"}'), "0.9.0");
});

void test("a version is behind by its numbers, and one that can't be read is not", () => {
  assert.equal(isBehind("0.9.0", "0.10.0"), true);
  assert.equal(isBehind("2.1.0", "2.1.0"), false);
  assert.equal(isBehind("2.2.0", "2.1.9"), false);
  assert.equal(isBehind("2.1.0-beta.3", "2.1.0"), true);
  assert.equal(isBehind("2.2.0-alpha.1", "2.1.0"), false);
  assert.equal(isBehind("2.1", "2.2.0"), false);
  assert.equal(isBehind("", "2.2.0"), false);
});
