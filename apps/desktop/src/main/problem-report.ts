// The technical details of a problem report, and the address that opens it on GitHub (PRIVACY.md).
// The details come from a list of allowed facts. No message, log line or path has a way in.
import type { KnownProviders } from "../shared/known-providers.ts";
import type { ProblemCheck, ProblemReport } from "../shared/problem-report.ts";
import type { ErrorFact } from "./error-facts.ts";
import { type KnownPerson, privateIn } from "./problem-private.ts";
import { type SystemFacts, systemLines, versionLabel } from "./settings-info.ts";

interface ProblemFacts extends SystemFacts {
  /** What the last checks said of each tool. */
  readonly tools: KnownProviders;
  readonly errors: readonly ErrorFact[];
}

const toolsIn = (known: KnownProviders): readonly string[] =>
  known.flatMap((entry) =>
    entry.kind === "tool" && entry.overview.state === "found"
      ? [`${entry.overview.id} ${versionLabel(entry.overview.version) ?? "(unrecognized)"}`]
      : [],
  );

const errorLines = ({ at, kind, name, code, places }: ErrorFact): readonly string[] => [
  [at, kind, name, code].filter((part) => part !== undefined).join(" "),
  ...places.map((place) => `  ${place}`),
];

/** The details the dialog starts with, in English as Copy diagnostics gives them. */
export function problemDetails({ tools, errors, ...system }: ProblemFacts): string {
  const found = toolsIn(tools);
  return [
    ...systemLines(system),
    `AI tools: ${found.length === 0 ? "none found" : found.join(", ")}`,
    ...(errors.length === 0
      ? ["Last errors: none"]
      : ["Last errors:", ...errors.flatMap(errorLines)]),
  ].join("\n");
}

const NEW_ISSUE = "https://github.com/ApplyCalm/applycalm/issues/new";

// Measured on 2026-12-26: GitHub failed at about 7,500 characters, and its sign-in page dropped a
// text at 5,400 and kept one at 4,500. Windows takes 2,081 (Electron's shell.openExternal).
const LIMIT = 4500;
const WINDOWS_LIMIT = 2000;

/** The address of a new issue with the report, or with its title alone when the rest is too long. */
export function issueAddress({ title, body }: ProblemReport, platform: string) {
  const address = new URL(NEW_ISSUE);
  address.searchParams.set("title", title);
  const short = address.href;
  address.searchParams.set("body", body);
  const whole = address.href.length < (platform === "win32" ? WINDOWS_LIMIT : LIMIT);
  return { address: whole ? address.href : short, whole };
}

const NOBODY: KnownPerson = { name: "", email: "", phone: "", companies: [] };

/** What the dialog says of `draft`. A workspace that can't be read must not stop a report of it. */
export async function checkReport(
  draft: ProblemReport,
  platform: string,
  knownPerson: () => Promise<KnownPerson>,
): Promise<ProblemCheck> {
  const person = await knownPerson().catch(() => undefined);
  return {
    whole: issueAddress(draft, platform).whole,
    mayHold: privateIn(`${draft.title}\n${draft.body}`, person ?? NOBODY),
    knewPerson: person !== undefined,
  };
}
