import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import {
  canReuseTestApp,
  collectWorkspaceDeps,
  inputsHash,
  putInPlace,
  readCachedDeps,
  rendererBaseInputs,
  rendererSources,
  rendererStamp,
  reuseCachedDir,
  stampOf,
  stateOf,
  syncTestApp,
} from "../../scripts/build-cache.ts";

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "applycalm-build-cache-"));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

void test("a renderer input replaced by a symlink cannot redirect the cache read", () => {
  withTempDir((dir) => {
    const file = join(dir, "file");
    const link = join(dir, "link");
    writeFileSync(file, "outside");
    symlinkSync(file, link);
    assert.throws(() => inputsHash([link]), { code: "ELOOP" });
  });
});

void test("workspace export maps invalidate a warm renderer build", () => {
  withTempDir((repo) => {
    const pkg = join(repo, "packages", "resume-engine");
    mkdirSync(pkg, { recursive: true });
    const manifest = join(pkg, "package.json");
    writeFileSync(manifest, JSON.stringify({ exports: { "./pdf-view": "./first.ts" } }));
    const inputs = rendererBaseInputs(join(repo, "apps", "desktop"), repo);
    const before = inputsHash(inputs);
    writeFileSync(manifest, JSON.stringify({ exports: { "./pdf-view": "./second.ts" } }));
    assert.notEqual(inputsHash(inputs), before);
  });
});

void test("stampOf changes when packaging config such as fuses or Info.plist changes", () => {
  const base = { electronVersion: "45.4.1", fuses: { runAsNode: false }, lsui: true };
  const changed = { electronVersion: "45.4.1", fuses: { runAsNode: true }, lsui: true };
  assert.notEqual(stampOf(base, []), stampOf(changed, []));
  assert.equal(stampOf(base, []), stampOf({ ...base }, []));
});

void test("a new text in a notice or in the command's script packs the test app anew", () => {
  withTempDir((dir) => {
    const legal = join(dir, "legal");
    mkdirSync(legal);
    writeFileSync(join(legal, "NOTICES.txt"), "one");
    const before = stampOf({}, [legal]);
    assert.equal(stampOf({}, [legal]), before);
    writeFileSync(join(legal, "NOTICES.txt"), "two");
    assert.notEqual(stampOf({}, [legal]), before);
  });
});

void test("an app whose newer copy went before it could take its place stays", () => {
  withTempDir((dir) => {
    const app = join(dir, "app");
    mkdirSync(app);
    writeFileSync(join(app, "main.js"), "old");
    assert.throws(() => putInPlace(join(dir, "gone"), app), { code: "ENOENT" });
    assert.equal(readFileSync(join(app, "main.js"), "utf8"), "old");
  });
});

void test("syncTestApp atomically swaps resources/app and invalidates stamp if copy fails", () => {
  withTempDir((dir) => {
    const stage = join(dir, "stage");
    const appDir = join(dir, "resources-app");
    const stampFile = join(dir, ".electron-stamp");
    mkdirSync(stage, { recursive: true });
    mkdirSync(appDir, { recursive: true });
    writeFileSync(stampFile, "v1");
    writeFileSync(join(appDir, "stale.js"), "old");
    writeFileSync(join(stage, "main.js"), "fresh");
    syncTestApp(stage, appDir, stampFile, "v1");
    assert.equal(existsSync(join(appDir, "stale.js")), false);
    assert.equal(readFileSync(join(appDir, "main.js"), "utf8"), "fresh");
    assert.equal(canReuseTestApp(stampFile, "v1", appDir), true);

    assert.throws(() => syncTestApp(join(dir, "missing"), appDir, stampFile, "v1"));
    assert.equal(canReuseTestApp(stampFile, "v1", appDir), false);
  });
});

void test("inputsHash changes on file edits, additions, removals and ignores node_modules or dist", () => {
  withTempDir((dir) => {
    const src = join(dir, "src");
    mkdirSync(join(src, "node_modules"), { recursive: true });
    mkdirSync(join(src, "dist"), { recursive: true });
    const appFile = join(src, "App.tsx");
    writeFileSync(appFile, "export const v = 1;");
    const first = inputsHash([src]);
    assert.equal(inputsHash([src]), first);

    writeFileSync(join(src, "node_modules", "ignored.js"), "change");
    writeFileSync(join(src, "dist", "ignored.js"), "change");
    assert.equal(inputsHash([src]), first);

    writeFileSync(appFile, "export const v = 2;");
    const edited = inputsHash([src]);
    assert.notEqual(edited, first);

    const added = join(src, "Extra.tsx");
    writeFileSync(added, "export const x = 1;");
    const withAdded = inputsHash([src]);
    assert.notEqual(withAdded, edited);

    rmSync(added);
    assert.equal(inputsHash([src]), edited);
  });
});

void test("collectWorkspaceDeps extracts sorted workspace file paths outside node_modules", () => {
  withTempDir((dir) => {
    const kept = join(dir, "packages", "core", "src", "a.ts");
    const ignoredNm = join(dir, "node_modules", "pkg", "index.js");
    mkdirSync(join(dir, "packages", "core", "src"), { recursive: true });
    mkdirSync(join(dir, "node_modules", "pkg"), { recursive: true });
    writeFileSync(kept, "");
    writeFileSync(ignoredNm, "");
    const output = {
      output: [
        {
          type: "chunk",
          modules: {
            [kept]: {},
            [ignoredNm]: {},
            "\0virtual:module": {},
            "/elsewhere/outside.ts": {},
          },
        },
        { type: "asset", fileName: "styles.css" },
      ],
    };
    assert.deepEqual(collectWorkspaceDeps(output, dir), [kept]);
    // The page holds a file that went since, so its cache has to know of it.
    rmSync(kept);
    assert.deepEqual(collectWorkspaceDeps(output, dir), [kept]);
  });
});

void test("reuseCachedDir copies cached output only when stamp matches and readCachedDeps validates JSON", () => {
  withTempDir((dir) => {
    const source = join(dir, "built");
    const cache = join(dir, "cache");
    const target = join(dir, "stage-renderer");
    const stampFile = join(dir, ".renderer-stamp");
    const depsFile = join(dir, ".renderer-deps.json");
    mkdirSync(source, { recursive: true });
    writeFileSync(join(source, "index.html"), "<div/>");

    assert.equal(readCachedDeps(depsFile), undefined);
    assert.equal(reuseCachedDir(stampFile, "s1", cache, target), false);

    syncTestApp(source, cache, stampFile, "s1");
    writeFileSync(depsFile, JSON.stringify(["/a.ts", "/b.ts"]));
    assert.deepEqual(readCachedDeps(depsFile), ["/a.ts", "/b.ts"]);
    assert.equal(reuseCachedDir(stampFile, "s2", cache, target), false);
    assert.equal(reuseCachedDir(stampFile, "s1", cache, target), true);
    assert.equal(readFileSync(join(target, "index.html"), "utf8"), "<div/>");

    writeFileSync(depsFile, "{bad json");
    assert.equal(readCachedDeps(depsFile), undefined);
  });
});

void test("rendererBaseInputs includes repo assets so SVG edits invalidate the renderer cache", () => {
  withTempDir((repo) => {
    const desktop = join(repo, "apps", "desktop");
    const asset = join(repo, "assets", "brand", "applycalm-mark-mono.svg");
    mkdirSync(join(repo, "assets", "brand"), { recursive: true });
    writeFileSync(asset, "<svg>v1</svg>");
    const inputs = rendererBaseInputs(desktop, repo);
    const first = inputsHash(inputs);
    writeFileSync(asset, "<svg>v2</svg>");
    assert.notEqual(inputsHash(inputs), first);
  });
});

void test("a page has a stamp only when nothing it was built from changed since the build began", () => {
  withTempDir((dir) => {
    const [src, packages] = [join(dir, "src"), join(dir, "packages")];
    for (const folder of [src, packages]) mkdirSync(folder);
    const [appFile, dep] = [join(src, "App.tsx"), join(packages, "dep.ts")];
    writeFileSync(appFile, "export const v = 1;");
    writeFileSync(dep, "export const d = 1;");
    const sources = [src, packages];
    const before = stateOf(sources);
    const stamp = (deps: readonly string[] = [dep]) =>
      rendererStamp({ sources, before }, [src], deps);
    assert.equal(stamp(), inputsHash([src, dep]));

    // A file nobody compared may have changed as the page was built.
    const elsewhere = join(dir, "packages-more.ts");
    writeFileSync(elsewhere, "");
    assert.equal(stamp([dep, elsewhere]), undefined);

    writeFileSync(dep, "export const d = 2;");
    assert.equal(stamp(), undefined);
    // The page may hold the text that stood there in between.
    writeFileSync(dep, "export const d = 1;");
    assert.equal(stamp(), undefined);
    rmSync(dep);
    assert.equal(stamp(), undefined);
  });
});

void test("an older file moved over one the page was built from leaves the page no stamp", () => {
  withTempDir((dir) => {
    const [dep, older] = [join(dir, "dep.ts"), join(dir, "..", `${basename(dir)}-older.ts`)];
    writeFileSync(older, "export const d = 2;");
    writeFileSync(dep, "export const d = 1;");
    const build = { sources: [dir], before: stateOf([dir]) };
    renameSync(older, dep);
    assert.equal(rendererStamp(build, [], [dep]), undefined);
  });
});

void test("every package the page takes a file from is compared, and only its own files make the stamp", () => {
  withTempDir((repo) => {
    const desktop = join(repo, "apps", "desktop");
    const [base, sources] = [rendererBaseInputs(desktop, repo), rendererSources(desktop, repo)];
    for (const name of ["browser-engine", "core", "harness-bridge"]) {
      const file = join(repo, "packages", name, "src", "a.ts");
      mkdirSync(dirname(file), { recursive: true });
      const [baseHash, before] = [inputsHash(base), inputsHash(sources)];
      writeFileSync(file, "");
      assert.equal(inputsHash(base), baseHash);
      assert.notEqual(inputsHash(sources), before);
    }
  });
});

void test("a save as the stamp is made never gives an older page the stamp of the newer code", () => {
  withTempDir((dir) => {
    const [appFile, dep] = [join(dir, "App.tsx"), join(dir, "dep.ts")];
    writeFileSync(appFile, "export const v = 1;");
    writeFileSync(dep, "export const d = 1;");
    const build = { sources: [dir], before: stateOf([dir]) };
    // The person saves the page's code as the build looks at what else the page holds.
    const deps = Object.defineProperty([dep], 0, {
      get: () => {
        writeFileSync(appFile, "export const v = 2;");
        return dep;
      },
    });
    assert.notEqual(rendererStamp(build, [appFile], deps), inputsHash([appFile, dep]));
  });
});
