// What the pre-commit hook runs: every quick check, and of the tests only those of what changed and
// of what is linked to it, as the owner chose on 2026-12-27. CI runs every test.
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join, relative, sep } from "node:path";
import { checkCores, git, listedPaths } from "./lib.ts";
import { ELECTRON_TESTS, unitTasks } from "./run-bun-unit.ts";
import { planOf, report, runAll, runInOwnTemp, type Task } from "./run-parallel.ts";

/** A change of one of these can change what every test does. */
const EVERYWHERE = /(^|\/)(package\.json|tsconfig\.json|bun\.lock|bunfig\.toml)$|^patches\//;
const SOURCE = /^(apps|checks|packages)\/.*\.tsx?$/;
const TEST = /\.test\.tsx?$/;
/** `check:repo` runs these with their coverage. */
const GUARD = "packages/browser-engine/tests/guard/";
/** A file a test names in its text, less the steps up to it, which it reads or starts by its path. */
const NAMED =
  /["'`/](?:\.{1,2}\/)*((?:[\p{L}\p{M}\p{N}_@.-]+\/)*[\p{L}\p{N}_@-][\p{L}\p{M}\p{N}_@. -]*\.\w+)["'`]/gu;
const FROM_HERE = /new URL\([^;]{0,200}?import\.meta\.url,?\s*\)/g;
const NAMES = /^(?:checks|.*\/(?:scripts|tests))\//;
const SOURCES = /^(apps|packages)\/[^/]+\/src\//;
/** The tests, and what tests use, that read any file of a folder, with the files they read. */
export const READERS: ReadonlyMap<string, RegExp> = new Map([
  ["apps/desktop/tests/e2e/shots-folder.test.ts", /^apps\/desktop\/tests\/e2e\//],
  ["apps/desktop/tests/forms/server.test.ts", /^apps\/desktop\/tests\/forms\/pages\//],
  ["apps/desktop/tests/main/electron-security.test.ts", SOURCES],
  ["apps/desktop/tests/renderer/third-language.test.ts", /^apps\/desktop\/locales\//],
  ["apps/desktop/tests/scripts/beside-main.test.ts", /^apps\/desktop\/packaging\/tray\//],
  ["apps/desktop/tests/scripts/guard-suite.test.ts", /^apps\/desktop\/tests\/e2e\//],
  ["apps/desktop/tests/scripts/pack-config.test.ts", /^apps\/desktop\/packaging\/icons\//],
  ["apps/desktop/tests/scripts/playbooks.test.ts", /^playbooks\//],
  ["apps/mobile/tests/engine.test.ts", /^apps\/mobile\/src\//],
  ["checks/tests/mutate-guard.test.ts", /^packages\/browser-engine\/(?:src|tests)\/guard\//],
  ["packages/browser-engine/tests/browser-profiles.test.ts", SOURCES],
  ["packages/browser-engine/tests/pictures.test.ts", SOURCES],
  ["packages/browser-engine/tests/remote-press.test.ts", SOURCES],
  ["packages/core/tests/phone-link/shared-files.test.ts", /^packages\/core\/src\/phone-link\//],
  [
    "packages/harness-bridge/tests/codex/replay.ts",
    /^packages\/harness-bridge\/tests\/fixtures\/codex\//,
  ],
]);

/** The tests that another test starts, with that one, as the name of a test is no link by itself. */
const STARTED: ReadonlyMap<string, string> = new Map([
  ["checks/tests/red-check.test.ts", "checks/tests/git-elsewhere.test.ts"],
]);

export type Imports = ReadonlyMap<string, readonly string[]>;

/** Gives which of the files `all` a text names by the end of their path. */
function namedIn(all: readonly string[]) {
  // A list that names a test does not run it.
  const byName = Map.groupBy(
    all.filter((file) => !TEST.test(file)),
    (file) => basename(file),
  );
  return (text: string) =>
    [...text.matchAll(NAMED)].flatMap(([, tail = ""]) =>
      (byName.get(basename(tail)) ?? []).filter((file) => `/${file}`.endsWith(`/${tail}`)),
    );
}

/**
 * The files of the repository in `root` that each of the `sources` among `all` imports. Those of a
 * test or a script also hold the files it names, as it reads or starts some by their path.
 */
export function importsOf(
  root: string,
  all: readonly string[],
  sources = all.filter((file) => SOURCE.test(file)),
): Imports {
  const named = namedIn(all);
  // The paths found are real ones, and a temporary folder on macOS is reached by a link.
  const real = realpathSync(root);
  const ts = new Bun.Transpiler({ loader: "ts" });
  const tsx = new Bun.Transpiler({ loader: "tsx" });
  const pathsIn = (file: string) => {
    const text = readFileSync(join(root, file), "utf8");
    const { imports } = (file.endsWith("x") ? tsx : ts).scan(text);
    const own = imports
      .filter(({ path }) => /^(\.|@applycalm\/)/.test(path))
      .map(({ path }) =>
        relative(real, realpathSync(Bun.resolveSync(path, join(root, file, "..")))),
      );
    // The app's own code names many files, and uses those it finds from its own place.
    const others = named(NAMES.test(file) ? text : (text.match(FROM_HERE) ?? []).join("\n"));
    return [...own.map((path) => path.split(sep).join("/")), ...others];
  };
  return new Map(sources.map((file) => [file, pathsIn(file)]));
}

/** The tests in `imports` that changed or that use a changed file, also through other files. */
export function linkedTests(imports: Imports, changed: readonly string[]): string[] {
  const tests = [...imports.keys()].filter((file) => TEST.test(file)).toSorted();
  if (changed.some((path) => EVERYWHERE.test(path))) return tests;
  const users = new Map<string, string[]>();
  for (const [file, paths] of imports) {
    for (const path of paths) users.set(path, [...(users.get(path) ?? []), file]);
  }
  const readers = [...READERS].filter(([, reads]) => changed.some((path) => reads.test(path)));
  const linked = new Set([...changed, ...readers.map(([test]) => test)]);
  for (const [test, starter] of STARTED) users.set(test, [...(users.get(test) ?? []), starter]);
  // A set also gives what is added while it is read, so this follows every link once.
  for (const file of linked) for (const user of users.get(file) ?? []) linked.add(user);
  return tests.filter((test) => linked.has(test));
}

/**
 * What the commit holds, or without one all that changed since the last, and the tests linked to it
 * in the repository in `root`. `run` is git there.
 */
export function changedTests(
  root: string,
  run = git,
): { readonly changed: readonly string[]; readonly tests: readonly string[] } {
  const untracked = listedPaths(run(["ls-files", "--others", "--exclude-standard", "-z"]));
  const gone = new Set(listedPaths(run(["ls-files", "--deleted", "-z"])));
  const files = [...listedPaths(run(["ls-files", "-z"])), ...untracked].filter(
    (file) => !gone.has(file),
  );
  // A file with a new name is one that went and one that came.
  const diff = (of: string) => listedPaths(run(["diff", "--name-only", "--no-renames", "-z", of]));
  const staged = diff("--cached");
  const changed = staged.length > 0 ? staged : [...diff("HEAD"), ...untracked];
  // A test may still name a file that is gone.
  const named = [...new Set([...files, ...changed])];
  const imports = importsOf(
    root,
    named,
    files.filter((file) => SOURCE.test(file)),
  );
  return { changed, tests: linkedTests(imports, changed) };
}

const onElectron = (file: string) => ELECTRON_TESTS.some((prefix) => file.startsWith(prefix));

/** The commands that run `tests`, each on the program its package's own script uses. */
export function testTasks(
  tests: readonly string[],
  electron: string,
  cores: number | undefined,
): Task[] {
  const onNode = tests.filter(onElectron);
  const limit = cores === undefined ? [] : [`--test-concurrency=${cores}`];
  return [
    ...unitTasks(
      tests.filter((file) => !onElectron(file)),
      cores,
    ),
    ...(onNode.length === 0
      ? []
      : [
          {
            name: "electron",
            command: electron,
            args: ["--test", "--test-timeout=60000", ...limit, ...onNode],
            env: { ELECTRON_RUN_AS_NODE: "1" },
          },
        ]),
  ];
}

async function main(): Promise<void> {
  const root = process.cwd();
  const cores = checkCores(process.env);
  const plan = planOf("check", cores);
  if (plan === undefined) throw new Error("run-parallel.ts has no group named check");
  const quick = plan.tasks.filter(({ name }) => name !== "test");
  const first = await runAll(quick, undefined, plan.limit);
  if (first.some(({ code }) => code !== 0)) return report(first);
  const { changed, tests: linked } = changedTests(root);
  const tests = linked.filter((test) => !test.startsWith(GUARD));
  const electron: unknown = createRequire(join(root, "packages/core/package.json"))("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  console.log(`${tests.length} test files are linked to the ${changed.length} changed files.`);
  const tasks = testTasks(tests, electron, cores);
  if (cores === undefined) return report([...first, ...(await runInOwnTemp(tasks))]);
  // The tests on Electron take every core they may, so they wait for the others.
  const onBun = await runInOwnTemp(
    tasks.filter(({ command }) => command === "bun"),
    cores,
  );
  const onNode = await runInOwnTemp(
    tasks.filter(({ command }) => command !== "bun"),
    1,
  );
  report([...first, ...onBun, ...onNode]);
}

if (import.meta.main) await main();
