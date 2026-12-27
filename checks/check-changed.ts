// What the pre-commit hook runs: every quick check, and of the tests only those of what changed and
// of what is linked to it, as the owner chose on 2026-12-27. CI runs every test.
import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import { checkCores, git, lines } from "./lib.ts";
import { ELECTRON_TESTS, unitTasks } from "./run-bun-unit.ts";
import { planOf, report, runAll, runInOwnTemp, type Task } from "./run-parallel.ts";

/** A change of one of these can change what every test does. */
const EVERYWHERE = /(^|\/)(package\.json|tsconfig\.json|bun\.lock|bunfig\.toml)$|^patches\//;
const SOURCE = /^(apps|checks|packages)\/.*\.tsx?$/;
const TEST = /\.test\.tsx?$/;
/** `check:repo` runs these with their coverage. */
const GUARD = "packages/browser-engine/tests/guard/";

export type Imports = ReadonlyMap<string, readonly string[]>;

/** The files of the repository in `root` that each of `files` imports. */
export function importsOf(root: string, files: readonly string[]): Imports {
  // The paths found are real ones, and a temporary folder on macOS is reached by a link.
  const real = realpathSync(root);
  const ts = new Bun.Transpiler({ loader: "ts" });
  const tsx = new Bun.Transpiler({ loader: "tsx" });
  const pathsIn = (file: string) => {
    const { imports } = (file.endsWith("x") ? tsx : ts).scan(
      readFileSync(join(root, file), "utf8"),
    );
    const own = imports.filter(({ path }) => /^(\.|@applycalm\/)/.test(path));
    return own.map(({ path }) => Bun.resolveSync(path, join(root, file, "..")));
  };
  return new Map(
    files.map((file) => [
      file,
      pathsIn(file).map((path) => relative(real, path).split(sep).join("/")),
    ]),
  );
}

/** The tests in `imports` that changed or that import a changed file, also through other files. */
export function linkedTests(imports: Imports, changed: readonly string[]): string[] {
  const tests = [...imports.keys()].filter((file) => TEST.test(file)).toSorted();
  if (changed.some((path) => EVERYWHERE.test(path))) return tests;
  const users = new Map<string, string[]>();
  for (const [file, paths] of imports) {
    for (const path of paths) users.set(path, [...(users.get(path) ?? []), file]);
  }
  const linked = new Set(changed);
  // A set also gives what is added while it is read, so this follows every link once.
  for (const file of linked) for (const user of users.get(file) ?? []) linked.add(user);
  return tests.filter((test) => linked.has(test));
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
  const quick = planOf("check", cores)?.tasks.filter(({ name }) => name !== "test") ?? [];
  const first = await runAll(quick, undefined, cores === undefined ? undefined : 1);
  if (first.some(({ code }) => code !== 0)) return report(first);
  const untracked = lines(git(["ls-files", "--others", "--exclude-standard"]));
  const files = [...lines(git(["ls-files"])), ...untracked];
  const gone = new Set(lines(git(["ls-files", "--deleted"])));
  // What the commit holds, or without one, everything that changed since the last.
  const staged = lines(git(["diff", "--name-only", "--cached"]));
  const changed =
    staged.length > 0 ? staged : [...lines(git(["diff", "--name-only", "HEAD"])), ...untracked];
  const sources = files.filter((file) => SOURCE.test(file) && !gone.has(file));
  const tests = linkedTests(importsOf(root, sources), changed).filter((t) => !t.startsWith(GUARD));
  const electron: unknown = createRequire(join(root, "packages/core/package.json"))("electron");
  if (typeof electron !== "string") throw new Error("electron gave no path to its binary");
  console.log(`${tests.length} test files are linked to the ${changed.length} changed files.`);
  report([...first, ...(await runInOwnTemp(testTasks(tests, electron, cores), cores))]);
}

if (import.meta.main) await main();
