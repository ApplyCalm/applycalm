import type { Finding } from "./lib.ts";

const maximumBytes = 32 * 1024;
const maximumLogLines = 30;
const headings = ["## Now", "## Next", "## Questions", "## Log"];
const logLine = /^- (\d{4}-\d{2}-\d{2})\b/;

function fault(message: string, fix: string): Finding {
  return { check: "handover", file: "PROGRESS.md", message, fix };
}

function logDates(text: string): string[] {
  // Its heading stands on a line of its own. Words elsewhere may name it.
  const lines = text.split("\n");
  const at = lines.findIndex((line) => line.trimEnd() === "## Log");
  const dates: string[] = [];
  for (const line of at === -1 ? [] : lines.slice(at + 1)) {
    const date = logLine.exec(line)?.[1];
    if (date) dates.push(date);
  }
  return dates;
}

/** PROGRESS.md is the handover file. It stays short, and its log is newest first. */
export function findProgressFaults(text: string): Finding[] {
  const findings: Finding[] = [];
  for (const heading of headings) {
    // Markdown reads a heading with spaces after it as the same heading.
    const times = text.split("\n").filter((line) => line.trimEnd() === heading).length;
    if (times === 0) {
      findings.push(
        fault(`The heading "${heading}" is missing.`, `Add the heading "${heading}" back.`),
      );
    }
    if (times > 1) {
      findings.push(
        fault(
          `The heading "${heading}" appears ${times} times.`,
          "Join its parts under one heading, as a rebase that kept both sides may have split them.",
        ),
      );
    }
  }
  if (new TextEncoder().encode(text).length > maximumBytes) {
    findings.push(fault("The file is over 32 KB.", "Move finished detail out of Now and Next."));
  }
  const dates = logDates(text);
  if (dates.length > maximumLogLines) {
    findings.push(
      fault(
        `The log has ${dates.length} lines.`,
        "Move the oldest lines to docs/log/<year>-<month>.md until 30 are left.",
      ),
    );
  }
  if (dates.some((date, index) => index > 0 && date > (dates[index - 1] ?? date))) {
    findings.push(fault("The log is out of date order.", "Sort the log lines, newest first."));
  }
  return findings;
}
