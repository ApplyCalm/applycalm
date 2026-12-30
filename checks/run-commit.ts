// Checks one commit as it is made (--message <file>, from the commit-msg hook),
// or every commit of a pull request (--range <base>..<head>, from CI).
import { readFileSync } from "node:fs";
import { findCommitFaults, type Commit } from "./commit.ts";
import { git, lines, listedPaths, printFindings, readList } from "./lib.ts";

function stagedCommit(messageFile: string): Commit {
  // `git commit -v` shows the change under this line, for the writer alone.
  const [words = ""] = readFileSync(messageFile, "utf8").split(/^# -{24} >8 -{24}$/m);
  // The empty lines stay, as they part the last words from those before them.
  const message = words
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("#"))
    .join("\n");
  return {
    id: "this commit",
    author: git(["config", "user.name"]).trim(),
    message,
    // --no-renames reports both old and new paths so renaming a judge file cannot slip past locally.
    files: listedPaths(git(["diff", "--cached", "--name-only", "--no-renames", "-z"])),
  };
}

function commitsInRange(range: string): Commit[] {
  return lines(git(["rev-list", "--no-merges", range])).map((id) => ({
    id: id.slice(0, 9),
    author: git(["log", "-1", "--format=%an", id]).trim(),
    message: git(["log", "-1", "--format=%B", id]),
    files: listedPaths(
      git(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", "-z", id]),
    ),
  }));
}

const [mode, value] = process.argv.slice(2);
if ((mode !== "--message" && mode !== "--range") || !value) {
  console.error("usage: bun checks/run-commit.ts --message <file> | --range <base>..<head>");
  process.exit(2);
}

const commits = mode === "--message" ? [stagedCommit(value)] : commitsInRange(value);
const judgePaths = readList("checks/judge-paths.txt");
const findings = commits.flatMap((commit) => findCommitFaults(commit, judgePaths));

printFindings(findings);
if (findings.length > 0) process.exit(1);
console.log(`Commit checks passed on ${commits.length} commit(s).`);
