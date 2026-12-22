import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { Effect, Result } from "effect";
import { binaryCacheKey, clearBinaryCaches } from "../../src/codex/binary-cache.ts";
import { codexInstalled, CodexNotFound } from "../../src/codex/probe.ts";
import { CatalogUnread, writeCatalog } from "../../src/codex/session.ts";
import { PicturesUnsupported } from "../../src/codex/traits.ts";
import { REQUEST, STAND_INS } from "../../scripts/codex/lockdown-run.ts";

const CATALOG_TEXT = JSON.stringify({
  models: [{ slug: REQUEST.model, input_modalities: ["text"] }],
});

function makeStub(bin: string, version: string, catalog: string) {
  const program = join(bin, "codex");
  const versionLog = join(bin, "version-calls");
  const catalogLog = join(bin, "catalog-calls");
  writeFileSync(join(bin, "catalog.json"), catalog);
  writeFileSync(
    program,
    [
      "#!/bin/sh",
      'here=$(dirname "$0")',
      'if [ "$1" = "--version" ]; then',
      '  echo x >> "$here/version-calls"',
      '  if [ -e "$here/fail-version" ]; then exit 1; fi',
      `  echo "codex-cli ${version}"`,
      "  exit 0",
      "fi",
      'if [ "$1" = "debug" ]; then',
      '  echo x >> "$here/catalog-calls"',
      '  cat "$here/catalog.json"',
      "  exit 0",
      "fi",
      "exit 1",
      "",
    ].join("\n"),
  );
  chmodSync(program, 0o755);
  return { program, versionLog, catalogLog };
}

function callCount(file: string): number {
  if (!existsSync(file)) return 0;
  return readFileSync(file, "utf8").trim().split("\n").filter(Boolean).length;
}

void test("codexInstalled caches by binary fingerprint and invalidates on binary change", async () => {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-ver-cache-"));
  const env = { PATH: "/usr/bin:/bin" };
  try {
    const { program, versionLog } = makeStub(bin, "0.177.0", CATALOG_TEXT);
    assert.equal(await Effect.runPromise(codexInstalled(program, env)), "0.177.0");
    assert.equal(await Effect.runPromise(codexInstalled(program, env)), "0.177.0");
    assert.equal(callCount(versionLog), 1);

    // Changing the binary content changes its size and mtime, invalidating the cached version.
    makeStub(bin, "0.178.0-next", CATALOG_TEXT);
    assert.equal(await Effect.runPromise(codexInstalled(program, env)), "0.178.0-next");
    assert.equal(callCount(versionLog), 2);
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});

void test("codexInstalled never caches a failed version check under the same fingerprint", async () => {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-ver-fail-"));
  const env = { PATH: "/usr/bin:/bin" };
  try {
    const { program, versionLog } = makeStub(bin, "0.177.0", CATALOG_TEXT);
    const flag = join(bin, "fail-version");
    writeFileSync(flag, "");
    const failed = await Effect.runPromise(Effect.result(codexInstalled(program, env)));
    assert.ok(Result.isFailure(failed) && failed.failure instanceof CodexNotFound);
    assert.equal(callCount(versionLog), 1);

    // Same unchanged binary succeeds once the failure condition clears.
    rmSync(flag);
    assert.equal(await Effect.runPromise(codexInstalled(program, env)), "0.177.0");
    assert.equal(callCount(versionLog), 2);
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});

void test("writeCatalog caches bundled models by binary fingerprint while writing each run catalog", async () => {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-cat-cache-"));
  const run1 = mkdtempSync(join(tmpdir(), "applycalm-run1-"));
  const run2 = mkdtempSync(join(tmpdir(), "applycalm-run2-"));
  const env = { PATH: "/usr/bin:/bin" };
  const base = {
    ...REQUEST,
    confirmedProvider: { name: null, address: `http://${STAND_INS.modelHost}/v1` },
    env,
  };
  try {
    const { program, catalogLog } = makeStub(bin, "0.177.0", CATALOG_TEXT);
    const first = await Effect.runPromise(writeCatalog({ ...base, cwd: run1, program }));
    const second = await Effect.runPromise(writeCatalog({ ...base, cwd: run2, program }));
    assert.equal(callCount(catalogLog), 1);
    assert.equal(existsSync(first.file), true);
    assert.equal(existsSync(second.file), true);

    // Picture validation still runs on a cached catalog.
    const pics = await Effect.runPromise(
      Effect.result(
        writeCatalog({
          ...base,
          cwd: run2,
          program,
          pictures: [{ kind: "png", bytes: new Uint8Array([1]) }],
        }),
      ),
    );
    assert.ok(Result.isFailure(pics) && pics.failure instanceof PicturesUnsupported);
    assert.equal(callCount(catalogLog), 1);

    // Replacing the binary invalidates the cached catalog.
    const withImages = JSON.stringify({
      models: [{ slug: REQUEST.model, input_modalities: ["text", "image"] }],
    });
    makeStub(bin, "0.178.0-updated", withImages);
    const updated = await Effect.runPromise(
      writeCatalog({
        ...base,
        cwd: run2,
        program,
        pictures: [{ kind: "png", bytes: new Uint8Array([1]) }],
      }),
    );
    assert.equal(existsSync(updated.file), true);
    assert.equal(callCount(catalogLog), 2);
  } finally {
    rmSync(bin, { recursive: true, force: true });
    rmSync(run1, { recursive: true, force: true });
    rmSync(run2, { recursive: true, force: true });
  }
});

void test("writeCatalog never caches an unreadable catalog failure under the same fingerprint", async () => {
  const bin = mkdtempSync(join(tmpdir(), "applycalm-cat-fail-"));
  const env = { PATH: "/usr/bin:/bin" };
  const base = {
    ...REQUEST,
    cwd: bin,
    confirmedProvider: { name: null, address: `http://${STAND_INS.modelHost}/v1` },
    env,
  };
  try {
    const { program, catalogLog } = makeStub(bin, "0.177.0", "not-json");
    const failed = await Effect.runPromise(Effect.result(writeCatalog({ ...base, program })));
    assert.ok(Result.isFailure(failed) && failed.failure instanceof CatalogUnread);
    assert.equal(callCount(catalogLog), 1);

    // Same unchanged binary succeeds once its printed catalog becomes valid.
    writeFileSync(join(bin, "catalog.json"), CATALOG_TEXT);
    const ok = await Effect.runPromise(writeCatalog({ ...base, program }));
    assert.equal(existsSync(ok.file), true);
    assert.equal(callCount(catalogLog), 2);
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});

void test("binaryCacheKey ignores non-executable PATH shadows, resolves relative paths from cwd, and clearBinaryCaches resets entries", async () => {
  const root = mkdtempSync(join(tmpdir(), "applycalm-key-"));
  const first = join(root, "first");
  const second = join(root, "second");
  mkdirSync(first);
  mkdirSync(second);
  try {
    const nonExec = join(first, "codex");
    writeFileSync(nonExec, "not executable");
    chmodSync(nonExec, 0o644);
    const { program, versionLog } = makeStub(second, "0.177.0", CATALOG_TEXT);
    const env = { PATH: `${first}${delimiter}${second}${delimiter}/usr/bin${delimiter}/bin` };
    const key = binaryCacheKey("codex", env);
    assert.ok(key !== undefined && key.startsWith(realpathSync(program)), String(key));
    assert.equal(binaryCacheKey("./codex", { PATH: "" }, second), binaryCacheKey(program, {}));
    assert.equal(binaryCacheKey("codex", { PATH: "second" }, root), binaryCacheKey(program, {}));

    assert.equal(await Effect.runPromise(codexInstalled(program, env)), "0.177.0");
    assert.equal(callCount(versionLog), 1);
    clearBinaryCaches();
    assert.equal(await Effect.runPromise(codexInstalled(program, env)), "0.177.0");
    assert.equal(callCount(versionLog), 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("binaryCacheKey reads Windows Path case-insensitively and prefers PATHEXT binaries over bare shims", () => {
  const dir = mkdtempSync(join(tmpdir(), "applycalm-win-key-"));
  try {
    const posixShim = join(dir, "codex");
    const cmdShim = join(dir, "codex.cmd");
    writeFileSync(posixShim, "#!/bin/sh\n");
    writeFileSync(cmdShim, "@echo off\r\n");
    const key = binaryCacheKey("codex", { Path: dir, PATHEXT: ".EXE;.CMD" }, undefined, "win32");
    assert.ok(key !== undefined && key.startsWith(realpathSync(cmdShim)), String(key));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
