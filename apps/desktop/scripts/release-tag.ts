// Fails a release's tag before anything is built from it: when it names another version
// than the app, when the checkout differs from its commit, when that is not on main, or when no
// lockdown probe of its code is recorded.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";

const readVersion = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ version: Schema.String })),
);

/** `tag` must be v and the version, so the release, its files and the app all say the same. */
export function checkTag(tag: string, manifest: string): void {
  const { version } = readVersion(manifest);
  if (tag !== `v${version}`)
    throw new Error(`The tag is ${tag}, and apps/desktop/package.json says ${version}.`);
}

/** This process's variables without git's own, which name another repository inside a git hook. */
export const outsideHook = (): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

/** Runs Git with its words in English. A status outside `answers` is its own failure, and thrown. */
function ranGit(repository: string, args: readonly string[], answers: readonly number[]) {
  const env = { ...outsideHook(), LC_ALL: "C" };
  const run = spawnSync("git", args, { cwd: repository, env, encoding: "utf8" });
  if (run.error !== undefined) throw run.error;
  if (run.status === null || !answers.includes(run.status))
    throw new Error(
      `git ${args.join(" ")} ended with ${String(run.status ?? run.signal)}: ${run.stderr}`,
    );
  return run;
}

/** What Git prints. */
const gitSays = (repository: string, ...args: string[]): string =>
  ranGit(repository, args, [0]).stdout.trimEnd();

/** Whether Git says yes, for the commands that say no with 1. */
const gitHolds = (repository: string, ...args: string[]): boolean =>
  ranGit(repository, args, [0, 1]).status === 0;

/** `commit` must be on main, where every change passed the checks and the owner's rules. */
export function checkOnMain(commit: string, repository: string): void {
  if (!gitHolds(repository, "merge-base", "--is-ancestor", commit, "origin/main"))
    throw new Error(`The tag's commit ${commit} is not on main.`);
}

/** The checkout must be the commit `tag` names, with no file changed or added since. */
export function checkCheckout(tag: string, repository: string): void {
  const tagged = `refs/tags/${tag}^{commit}`;
  if (!gitHolds(repository, "rev-parse", "--verify", "--quiet", tagged))
    throw new Error(`Git knows no tag ${tag}.`);
  if (gitSays(repository, "rev-parse", "HEAD") !== gitSays(repository, "rev-parse", tagged))
    throw new Error(`The checkout is not the commit of ${tag}.`);
  const changed = gitSays(repository, "status", "--porcelain", "--untracked-files=all");
  if (changed !== "")
    throw new Error(`A release holds the files of its tag alone. Changed:\n${changed}`);
}

/** The code that starts each AI tool, takes its own tools away and gives it ApplyCalm's. */
const LOCKDOWN = "packages/harness-bridge/src";

/** `probed` must be a commit this release grew from, with the same lockdown code. */
function checkUnchanged(probed: string, repository: string): void {
  if (!/^[0-9a-f]{7,40}$/.test(probed))
    throw new Error(`A lockdown probe names no commit: "${probed}".`);
  if (
    !gitHolds(repository, "rev-parse", "--verify", "--quiet", `${probed}^{commit}`) ||
    !gitHolds(repository, "merge-base", "--is-ancestor", probed, "HEAD")
  )
    throw new Error(`The probed commit ${probed} is not part of this release.`);
  if (!gitHolds(repository, "diff", "--quiet", probed, "HEAD", "--", LOCKDOWN))
    throw new Error(`${LOCKDOWN} changed since the lockdown probe of ${probed}. Run it again.`);
}

/**
 * `guide` must record a lockdown probe for `tag` (ARCHITECTURE §3.3), and none that failed or
 * that ran on other code.
 */
export function checkProbe(tag: string, guide: string, repository: string): void {
  const rows = guide
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .filter((cells) => tag !== "" && cells[1] === tag);
  if (rows.length === 0)
    throw new Error(`docs/RELEASING.md records no lockdown probe for ${tag || "an empty tag"}.`);
  for (const [, , , probed, tool, result] of rows) {
    if (result !== "Passed")
      throw new Error(`The lockdown probe of ${String(tool)} says ${String(result)} for ${tag}.`);
    checkUnchanged(probed ?? "", repository);
  }
}

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

if (import.meta.main) {
  const tag = process.argv[2] ?? "";
  checkTag(tag, read("../package.json"));
  const repository = fileURLToPath(new URL("../../..", import.meta.url));
  checkCheckout(tag, repository);
  checkOnMain("HEAD", repository);
  checkProbe(tag, read("../../../docs/RELEASING.md"), repository);
}
