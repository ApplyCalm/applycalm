import { isDocument, matchesAny, type Finding } from "./lib.ts";

export interface Commit {
  readonly id: string;
  readonly author: string;
  readonly message: string;
  readonly files: readonly string[];
}

const verifiedLine = /^Verified: \S/m;
/** A line such as `Co-Authored-By: Rana` or `Fixes: #12`, which git keeps after a message's words. */
const trailer = /^(?:[A-Za-z]+(?:-[A-Za-z]+)*-by|cc|closes|fixes|refs): \S/i;

/** Whether the message ends with its `Verified:` line, which may run on over several lines. */
function endsVerified(message: string): boolean {
  const parts = message.trim().split(/\n\s*\n/);
  const own = parts.findLast((part) => !part.split("\n").every((line) => trailer.test(line)));
  return own !== undefined && verifiedLine.test(own);
}

/** Dependabot writes its own messages and cannot add a `Verified:` line. */
function isDependencyBot(commit: Commit): boolean {
  return commit.author === "dependabot[bot]";
}

function missingVerifiedLine(commit: Commit, code: readonly string[]): Finding[] {
  if (code.length === 0 || endsVerified(commit.message)) return [];
  return [
    {
      check: "verified-line",
      file: commit.id,
      message: `The commit changes code (${code[0]}) and its message does not end with a \`Verified:\` line.`,
      fix: "End the message with `Verified: <what you ran and what you saw>`, or `Verified: none, <reason>`.",
    },
  ];
}

function mixesJudgeAndCode(commit: Commit, code: readonly string[], judge: readonly string[]) {
  // Every file counts as a judge, documents too: the list of judge paths is a .txt file.
  const judged = commit.files.filter((file) => matchesAny(file, judge));
  const other = code.filter((file) => !matchesAny(file, judge));
  if (judged.length === 0 || other.length === 0) return [];
  return [
    {
      check: "judge",
      file: commit.id,
      message: `The commit changes a check (${judged[0]}) and the code it judges (${other[0]}).`,
      fix: "Split it. A commit that changes a path in checks/judge-paths.txt changes no other code.",
    },
  ];
}

function leavesProgressUnchanged(commit: Commit, code: readonly string[]): Finding[] {
  if (code.length === 0 || commit.files.includes("PROGRESS.md")) return [];
  return [
    {
      check: "handover",
      file: commit.id,
      message: "The commit changes code and leaves PROGRESS.md as it was.",
      fix: "Update `Now` in PROGRESS.md and add one dated line under `Log`, in the same commit.",
    },
  ];
}

/** The rules one commit must keep. `judge` is the list in checks/judge-paths.txt. */
export function findCommitFaults(commit: Commit, judge: readonly string[]): Finding[] {
  if (isDependencyBot(commit)) return [];
  // A list the checks read, as judge-paths.txt, changes what they refuse, so it counts as code,
  // while a markdown doc in a judge folder (such as .github/pull_request_template.md) stays a doc.
  const code = commit.files.filter(
    (file) => !isDocument(file) || (matchesAny(file, judge) && !file.endsWith(".md")),
  );
  return [
    ...missingVerifiedLine(commit, code),
    ...mixesJudgeAndCode(commit, code, judge),
    ...leavesProgressUnchanged(commit, code),
  ];
}
