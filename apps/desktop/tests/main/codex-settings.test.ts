import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  chooseActiveModel,
  installManagedCodex,
  probeCodexOverview,
  resolveExecutable,
} from "../../src/main/codex-settings.ts";

const root = mkdtempSync(join(tmpdir(), "applycalm-codex-settings-"));
after(() => rmSync(root, { recursive: true, force: true }));

const here = dirname(fileURLToPath(import.meta.url));
const stub = join(
  here,
  "..",
  "..",
  "..",
  "..",
  "packages",
  "harness-bridge",
  "tests",
  "fixtures",
  "codex",
  "record-args.ts",
);

void test("resolveExecutable finds an executable on PATH, skips directories and non-executables", () => {
  const dir = join(root, "bin");
  mkdirSync(join(dir, "codex"), { recursive: true });
  const second = join(root, "bin2");
  mkdirSync(second, { recursive: true });
  const nonExec = join(second, "codex");
  writeFileSync(nonExec, "#!/bin/sh\n");
  chmodSync(nonExec, 0o644);
  const third = join(root, "bin3");
  mkdirSync(third, { recursive: true });
  const execFile = join(third, "codex");
  writeFileSync(execFile, "#!/bin/sh\n");
  chmodSync(execFile, 0o755);

  const found = resolveExecutable("codex", { PATH: `${dir}:${second}:${third}` });
  assert.equal(found, execFile);
  assert.equal(resolveExecutable(execFile, { PATH: "" }), execFile);
  assert.equal(resolveExecutable(nonExec, { PATH: "" }), null);
  assert.equal(resolveExecutable("missing-tool-name", { PATH: third }), null);
});

void test("chooseActiveModel prefers Settings override, then Codex config, then default model", () => {
  const models = [
    { id: "gpt-6.2-sol", displayName: "GPT-6.2-Sol", isDefault: true },
    { id: "gpt-6.2-astra", displayName: "GPT-6.2-Astra", isDefault: false },
  ];
  assert.equal(chooseActiveModel("gpt-6.2-astra", "gpt-6.2-sol", models), "gpt-6.2-astra");
  assert.equal(chooseActiveModel(null, "gpt-6.2-astra", models), "gpt-6.2-astra");
  assert.equal(chooseActiveModel(null, null, models), "gpt-6.2-sol");
  assert.equal(chooseActiveModel(null, null, []), null);
});

void test("probeCodexOverview reports missing when binary is absent and error when app-server exits early", async () => {
  const runsDir = join(root, "runs");
  mkdirSync(runsDir, { recursive: true });

  const missing = await probeCodexOverview({
    program: "codex-definitely-missing",
    configuredPath: null,
    selectedModel: null,
    env: { PATH: "" },
    runsDir,
  });
  assert.equal(missing.state, "missing");
  assert.equal(missing.binaryPath, null);
  assert.equal(missing.signedIn, false);

  const errored = await probeCodexOverview({
    program: stub,
    configuredPath: stub,
    selectedModel: null,
    env: { PATH: process.env["PATH"] ?? "", APPLYCALM_FAKE_VERSION: "codex-cli 2.1.0" },
    runsDir,
  });
  assert.equal(errored.state, "error");
  assert.equal(errored.binaryPath, stub);
  assert.equal(errored.version, "2.1.0");
});

void test("installManagedCodex returns manual guide when npm is absent and invokes npm with fixed args when present", async () => {
  const userData = join(root, "userdata-no-npm");
  mkdirSync(userData, { recursive: true });
  const manual = await installManagedCodex({ userData, env: { PATH: "" } });
  assert.deepEqual(manual, {
    kind: "manual",
    url: "https://developers.openai.com/codex/cli",
  });

  const fakeBin = join(root, "fake-npm-bin");
  mkdirSync(fakeBin, { recursive: true });
  const argsFile = join(root, "npm-args.json");
  const fakeNpm = join(fakeBin, "npm");
  const userDataWithNpm = join(root, "userdata-with-npm");
  mkdirSync(userDataWithNpm, { recursive: true });
  const expectedBin = join(userDataWithNpm, "tools", "codex", "node_modules", ".bin", "codex");
  writeFileSync(
    fakeNpm,
    `#!/usr/bin/env bun
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));
mkdirSync(dirname(${JSON.stringify(expectedBin)}), { recursive: true });
writeFileSync(${JSON.stringify(expectedBin)}, "#!/bin/sh\\necho codex-cli 0.174.0\\n");
chmodSync(${JSON.stringify(expectedBin)}, 0o755);
`,
  );
  chmodSync(fakeNpm, 0o755);

  const installed = await installManagedCodex({
    userData: userDataWithNpm,
    env: { PATH: `${fakeBin}:${process.env["PATH"] ?? ""}` },
  });
  assert.deepEqual(installed, { kind: "installed", binaryPath: expectedBin });
  const passedArgs: unknown = JSON.parse(readFileSync(argsFile, "utf8"));
  assert.deepEqual(passedArgs, [
    "install",
    "--no-audit",
    "--no-fund",
    "--prefix",
    join(userDataWithNpm, "tools", "codex"),
    "@openai/codex",
  ]);
});
