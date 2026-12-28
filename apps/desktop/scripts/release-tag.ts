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

const gitIn = (repository: string, ...args: string[]) =>
  spawnSync("git", args, { cwd: repository, env: outsideHook(), encoding: "utf8" });

/** `commit` must be on main, where every change passed the checks and the owner's rules. */
export function checkOnMain(commit: string, repository: string): void {
  const args = ["merge-base", "--is-ancestor", commit, "origin/main"];
  const { status, stderr } = gitIn(repository, ...args);
  if (status === 0) return;
  if (status === 1) throw new Error(`The tag's commit ${commit} is not on main.`);
  throw new Error(`Git could not compare ${commit} with origin/main: ${stderr}`);
}

/** The checkout must be the commit `tag` names, with no file changed or added since. */
export function checkCheckout(tag: string, repository: string): void {
  const tagged = gitIn(repository, "rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`);
  if (tagged.status !== 0) throw new Error(`Git knows no tag ${tag}.`);
  const head = gitIn(repository, "rev-parse", "HEAD");
  if (head.status !== 0 || head.stdout !== tagged.stdout)
    throw new Error(`The checkout is not the commit of ${tag}.`);
  const changed = gitIn(repository, "status", "--porcelain", "--untracked-files=all");
  if (changed.status !== 0) throw new Error(`Git could not read the checkout: ${changed.stderr}`);
  if (changed.stdout !== "")
    throw new Error(`A release holds the files of its tag alone. Changed:\n${changed.stdout}`);
}

/** The code that starts each AI tool, takes its own tools away and gives it ApplyCalm's. */
const LOCKDOWN = "packages/harness-bridge/src";

/** `probed` must be a commit this release grew from, with the same lockdown code. */
function checkUnchanged(probed: string, repository: string): void {
  if (!/^[0-9a-f]{7,40}$/.test(probed))
    throw new Error(`A lockdown probe names no commit: "${probed}".`);
  if (gitIn(repository, "merge-base", "--is-ancestor", probed, "HEAD").status !== 0)
    throw new Error(`The probed commit ${probed} is not part of this release.`);
  if (gitIn(repository, "diff", "--quiet", probed, "HEAD", "--", LOCKDOWN).status !== 0)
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
