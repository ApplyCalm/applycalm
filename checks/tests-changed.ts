// ENGINEERING §3.2: a pull request that changes source changes a test too, unless a maintainer's
// label exempts it. The labels and the reason come from GitHub's event file, so no shell reads them.
import { existsSync, readFileSync } from "node:fs";
import { changedFiles, gitIn, listedPaths, printFindings, type Finding } from "./lib.ts";
import { ELECTRON_TESTS } from "./run-bun-unit.ts";

/** One file a pull request adds, changes or removes. */
export interface Change {
  readonly path: string;
  readonly removed: boolean;
  /** Whether it gains a line. A test that only loses some has nothing new that can fail. */
  readonly adds: boolean;
  /** Whether a playbook keeps the settings above its text, which the guard reads. */
  readonly sameSettings: boolean;
}

export interface PullRequest {
  readonly labels: readonly string[];
  readonly body: string;
}

export const EXEMPTIONS = ["refactor", "tests-only", "text-only", "spike"] as const;
export type Exemption = (typeof EXEMPTIONS)[number];

type Kind = "source" | "spike" | "words" | "test" | "support" | "other";

/** A test counts where a runner finds it: `run-bun-unit.ts` and each package's own, or `e2e.ts`. */
function isTestFile(path: string): boolean {
  if (/^apps\/desktop\/tests\/e2e\/[^/]+\.e2e\.ts$/.test(path)) return true;
  if (!/^(?:apps|packages|checks)\/.*\.test\.tsx?$/.test(path)) return false;
  // The scripts of the packages on Electron's Node take these alone.
  if (ELECTRON_TESTS.some((prefix) => path.startsWith(prefix)))
    return /^[^/]+\/[^/]+\/tests\/(?!runs\/).*\.test\.ts$/.test(path);
  return !/\/(?:dist|node_modules)\//.test(path);
}

/** What a changed file is. A list, a document and a workflow file are "other", which asks for no test. */
export function kindOf(change: Change): Kind {
  const { path } = change;
  if (isTestFile(path)) return "test";
  if (/^(?:(?:apps|packages)\/[^/]+|checks)\/tests\//.test(path)) return "support";
  if (/^(?:apps|packages)\/[^/]+\/src\//.test(path) || /^checks\/[^/]+\.ts$/.test(path))
    return "source";
  if (/^spikes\/.*\.tsx?$/.test(path)) return "spike";
  if (/^apps\/[^/]+\/locales\//.test(path)) return "words";
  if (/^playbooks\/.*\.md$/.test(path)) return change.sameSettings ? "words" : "source";
  return "other";
}

function property(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  return new Map<string, unknown>(Object.entries(value)).get(key);
}

/** The labels and the text of the pull request in GitHub's event, or none of either outside one. */
export function readPullRequest(event: string): PullRequest {
  const pull = property(JSON.parse(event), "pull_request");
  const labels = property(pull, "labels");
  const body = property(pull, "body");
  return {
    labels: (Array.isArray(labels) ? labels : [])
      .map((label: unknown) => property(label, "name"))
      .filter((name) => typeof name === "string"),
    body: typeof body === "string" ? body : "",
  };
}

export const exemptionsOf = (pull: PullRequest): Exemption[] =>
  EXEMPTIONS.filter((name) => pull.labels.includes(name));

/** The text GitHub shows: a comment ends at its first `-->`, and one nobody closed hides the rest. */
const shownOf = (body: string): string =>
  body
    .split("<!--")
    .map((part, at) => (at === 0 ? part : part.split("-->").slice(1).join("-->")))
    .join("");

/** Whether the text gives a reason. The template's own example sits in a comment and counts for none. */
const givesReason = (body: string): boolean => /^Exemption:[ \t]*\S/m.test(shownOf(body));

const fault = (file: string, message: string, fix: string): Finding => ({
  check: "tests-changed",
  file,
  message,
  fix,
});

/** A test that only loses lines, as one does whose code is gone. */
const onlyLoses = (change: Change): boolean => kindOf(change) === "test" && !change.adds;

// What each label may not go with, since the exemption would then cover more than it says.
const REFUSED: Readonly<Record<Exemption, readonly Kind[]>> = {
  refactor: ["test", "support"],
  "tests-only": ["source", "words", "spike"],
  "text-only": ["source", "spike"],
  spike: ["source", "words"],
};

function exemptionFaults(
  exemption: Exemption,
  changes: readonly Change[],
  body: string,
): Finding[] {
  // Code that is gone takes its tests with it. With no code changed, a lost test is no refactor.
  const lost = exemption === "refactor" && changes.some((change) => kindOf(change) === "source");
  const outside = changes.find(
    (change) => REFUSED[exemption].includes(kindOf(change)) && !(lost && onlyLoses(change)),
  );
  return [
    ...(outside === undefined
      ? []
      : [
          fault(
            outside.path,
            `The label "${exemption}" does not cover this file.`,
            "Remove the label, or move the file to a pull request of its own.",
          ),
        ]),
    ...(givesReason(body)
      ? []
      : [
          fault(
            "the pull request",
            `The label "${exemption}" has no written reason.`,
            "Add a line to the pull request's text: `Exemption: <why no test changes>`.",
          ),
        ]),
  ];
}

/** The faults of a pull request that makes `changes`. */
export function findTestsChangedFaults(changes: readonly Change[], pull: PullRequest): Finding[] {
  const [exemption, second] = exemptionsOf(pull);
  if (exemption !== undefined && second !== undefined) {
    return [
      fault(
        "the pull request",
        `It has two exemption labels, "${exemption}" and "${second}".`,
        "Keep the one that fits, or split the pull request.",
      ),
    ];
  }
  if (exemption !== undefined) return exemptionFaults(exemption, changes, pull.body);
  const source = changes.find((change) => ["source", "spike", "words"].includes(kindOf(change)));
  const tested = changes.some((change) => kindOf(change) === "test" && change.adds);
  if (source === undefined || tested) return [];
  return [
    fault(
      source.path,
      "The pull request changes source and adds or changes no test.",
      `Add a test that fails without the change, or ask a maintainer for a label: ${EXEMPTIONS.join(", ")}.`,
    ),
  ];
}

/** The settings above a playbook's text, with the line ends the build reads, if it has any. */
const settingsOf = (text: string): string | undefined =>
  /^---\n[\s\S]*?\n---\n/.exec(text.replaceAll("\r\n", "\n"))?.[0];

/** Every file `head` changes since it left `base`, in the repository at `root`. */
export function changesBetween(root: string, base: string, head: string): Change[] {
  const from = gitIn(root, ["merge-base", base, head]).trim();
  const diff = (form: string) => gitIn(root, ["diff", form, "-z", "--no-renames", from, head]);
  const added = new Map(
    listedPaths(diff("--numstat")).map((row) => {
      const [count = "", , ...path] = row.split("\t");
      return [path.join("\t"), count !== "0"];
    }),
  );
  return changedFiles(diff("--name-status")).map(({ status, path }) => {
    const settings = (commit: string) => settingsOf(gitIn(root, ["show", `${commit}:${path}`]));
    const kept = status === "M" && path.startsWith("playbooks/") ? settings(from) : undefined;
    const sameSettings = kept !== undefined && kept === settings(head);
    return { path, removed: status === "D", adds: added.get(path) === true, sameSettings };
  });
}

/** The pull request GitHub's event file describes, or one with no label when a person runs this. */
export function currentPullRequest(): PullRequest {
  const file = process.env["GITHUB_EVENT_PATH"];
  return file !== undefined && existsSync(file)
    ? readPullRequest(readFileSync(file, "utf8"))
    : { labels: [], body: "" };
}

function main(): void {
  const [base, head] = process.argv.slice(2);
  if (base === undefined || head === undefined) {
    console.error("usage: bun checks/tests-changed.ts <base> <head>");
    process.exit(2);
  }
  const changes = changesBetween(process.cwd(), base, head);
  const findings = findTestsChangedFaults(changes, currentPullRequest());
  printFindings(findings);
  if (findings.length > 0) process.exit(1);
  console.log(`The tests change with the source, or need not, in ${changes.length} changed files.`);
}

if (import.meta.main) main();
