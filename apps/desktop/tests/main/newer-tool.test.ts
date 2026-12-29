// Whether a newer version of a tool is out, on real files and a real local server.
import assert from "node:assert/strict";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { allowLocalSites } from "@applycalm/browser-engine/guard/public";
import { type NewerServices, newestTools, toldNewer } from "../../src/main/newer-tool.ts";
import type { ShownTool } from "../../src/shared/tool-calls.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "applycalm-newer-tool-")));
const asked: string[] = [];
const answers = new Map<string, string>();
const server = createServer((request, response) => {
  asked.push(request.url ?? "");
  const answer = answers.get(request.url ?? "");
  response.writeHead(answer === undefined ? 503 : answer === "" ? 404 : 200).end(answer);
});
let standIn = "";

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  standIn = `http://127.0.0.1:${String(address.port)}`;
  allowLocalSites([standIn]);
});
beforeEach(() => {
  asked.length = 0;
  answers.clear();
});
after(() => {
  server.close();
  rmSync(root, { recursive: true, force: true });
});

const CODEX = "/registry.npmjs.org/@openai%2Fcodex/latest";
const HOUR = 60 * 60_000;

/** What the page hears, from one main process. */
function newerTools(...given: Parameters<typeof newestTools>) {
  const newest = newestTools(...given);
  return async (shown: ShownTool) => toldNewer(await newest(shown));
}

function plant(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "#!/bin/sh\n");
  chmodSync(path, 0o755);
  return path;
}

/** A computer whose npm installed Codex, and what the app reads of it. */
function computer(name: string, chosen: { toolVersions?: boolean; codex?: string } = {}) {
  const base = join(root, name);
  const bin = join(base, "bin");
  mkdirSync(bin, { recursive: true });
  const real = plant(join(base, "lib", "node_modules", "@openai", "codex", "bin", "codex.js"));
  symlinkSync(real, join(bin, "codex"));
  const services: NewerServices = {
    searchRoots: { pathDirs: [bin], home: join(base, "home"), appDirs: [], platform: "darwin" },
    installEnv: {},
    settings: () => ({
      language: "en",
      appearance: "system",
      ...(chosen.toolVersions === undefined ? {} : { toolVersions: chosen.toolVersions }),
    }),
    pathOf: () => chosen.codex ?? null,
  };
  return { base, bin, services };
}

const codex = (version: string) => ({ tool: "codex", version });

/** What npm runs to bring `name` to `version` in `folder`. */
const npm = (folder: string, name: string, version: string) =>
  `npm install -g --prefix ${folder} --allow-scripts=${name} ${name}@${version}`;

void test("a tool behind its newest version gets that version and the command", async () => {
  const { base, bin, services } = computer("behind");
  answers.set(CODEX, '{"version":"0.180.0"}');
  const newer = newerTools(services, { standIn });
  const command = npm(base, "@openai/codex", "0.180.0");
  // No npm is found here, so the person runs the command where theirs is.
  assert.deepEqual(await newer(codex("0.175.0")), { version: "0.180.0", command, runs: false });
  plant(join(bin, "npm"));
  assert.deepEqual(await newer(codex("0.175.0")), { version: "0.180.0", command, runs: true });
  assert.equal(await newer(codex("0.180.0")), null);
});

void test("the registry is asked once an hour, and again at once after it gave no answer", async () => {
  const { base, services } = computer("hourly");
  let now = 0;
  const newer = newerTools(services, { standIn, now: () => now });
  assert.equal(await newer(codex("0.1.0")), "failed");
  assert.equal(asked.length, 1);
  answers.set(CODEX, '{"version":"0.2.0"}');
  const both = await Promise.all([newer(codex("0.1.0")), newer(codex("0.1.0"))]);
  assert.deepEqual(
    both,
    ["0.2.0", "0.2.0"].map((version) => ({
      version,
      command: npm(base, "@openai/codex", version),
      runs: false,
    })),
  );
  assert.equal(asked.length, 2);
  now += HOUR - 1;
  await newer(codex("0.1.0"));
  assert.equal(asked.length, 2);
  now += 2;
  await newer(codex("0.1.0"));
  assert.deepEqual(asked, [CODEX, CODEX, CODEX]);
});

void test("a registry that names no release has answered, and is left alone for the hour", async () => {
  const { services } = computer("no-release");
  for (const answer of ['{"version":"0.181.0-alpha.1"}', '{"version":"latest"}', ""]) {
    asked.length = 0;
    answers.set(CODEX, answer);
    const newer = newerTools(services, { standIn });
    assert.equal(await newer(codex("0.180.0")), null, answer);
    assert.equal(await newer(codex("0.180.0")), null, answer);
    assert.deepEqual(asked, [CODEX], answer);
  }
});

void test("nothing is asked with the choice off, or for a tool that is not there", async () => {
  const off = computer("off", { toolVersions: false });
  assert.equal(await newerTools(off.services, { standIn })(codex("0.1.0")), null);
  const { services } = computer("elsewhere", { codex: join(root, "nothing") });
  assert.equal(await newerTools(services, { standIn })(codex("0.1.0")), null);
  assert.equal(await newerTools(services, { standIn })({ tool: "grok", version: "1.0.0" }), null);
  assert.deepEqual(asked, []);
});

void test("Claude Code is asked for on the channel its own settings name", async () => {
  const { base, bin, services } = computer("channel");
  symlinkSync(plant(join(base, ".local/share/claude/versions/2.1.0")), join(bin, "claude"));
  answers.set("/downloads.claude.ai/claude-code-releases/latest", "2.3.0");
  answers.set("/downloads.claude.ai/claude-code-releases/stable", "2.2.0");
  const newest = async (installEnv = {}) => {
    const newer = newerTools({ ...services, installEnv }, { standIn });
    const answer = await newer({ tool: "claude", version: "2.1.0" });
    return answer === null || answer === "failed" ? undefined : answer.version;
  };
  assert.equal(await newest(), "2.3.0");
  const file = join(base, "home", ".claude", "settings.json");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '{"autoUpdatesChannel":"stable"}');
  assert.equal(await newest(), "2.2.0");
  assert.equal(await newest({ CLAUDE_CONFIG_DIR: "" }), "2.2.0");
  // What Claude Code itself can't read names no channel to ask.
  writeFileSync(file, "{");
  assert.equal(await newest(), undefined);
});

void test("OpenCode's next generation is no update, as it changes the database for good", async () => {
  const { base, services } = computer("generations");
  plant(join(base, "home", ".opencode", "bin", "opencode"));
  answers.set("/registry.npmjs.org/opencode-ai/latest", '{"version":"2.0.0"}');
  const newer = newerTools(services, { standIn });
  assert.equal(await newer({ tool: "opencode", version: "1.4.0" }), null);
  assert.equal(asked.length, 1);
});

void test("Pi of npm on Windows is told by the file that Node runs, not by its command file", async () => {
  const bin = join(root, "windows", "npm");
  const pi = "@earendil-works/pi-coding-agent";
  plant(join(bin, "pi.cmd"));
  plant(join(bin, "node.exe"));
  plant(join(bin, "node_modules", pi, "dist", "bundle", "cli.js"));
  const { services } = computer("windows-pi");
  const searchRoots = { ...services.searchRoots, pathDirs: [bin], platform: "win32" as const };
  answers.set(
    "/registry.npmjs.org/@earendil-works%2Fpi-coding-agent/latest",
    '{"version":"1.2.0"}',
  );
  const newer = newerTools({ ...services, searchRoots }, { standIn });
  assert.deepEqual(await newer({ tool: "pi", version: "1.1.0" }), {
    version: "1.2.0",
    command: `npm install -g --prefix ${bin} --allow-scripts=${pi} '${pi}@1.2.0'`,
    runs: false,
  });
});
