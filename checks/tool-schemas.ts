// Rule 26 (MCP half): every ac_ tool in packages/harness-bridge/src/tools/ declares an explicit
// Effect Schema (or Tool.EmptyParams) for its parameters, never Schema.Unknown or Schema.Any.
import { withoutComments, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

export const TOOLS_DIR = "packages/harness-bridge/src/tools/";

const TOOL_MAKE = /\bTool\.make\s*\(\s*["']([^"']+)["']\s*,/g;
const PARAMS_FIELD = /\bparameters\s*:\s*([^,\n}]+)/;
const WEAK_SCHEMA = /\bSchema\.(?:Unknown|Any)\b/;

function fault(file: string, message: string, fix: string): Finding {
  return { check: "tool-schemas", file, message, fix };
}

function matchingParen(source: string, open: number): number {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "(") depth += 1;
    else if (source[i] === ")") depth -= 1;
    if (depth === 0) return i;
  }
  return source.length;
}

function checkToolCall(file: string, name: string, body: string): Finding[] {
  const findings: Finding[] = [];
  if (!name.startsWith("ac_")) {
    findings.push(
      fault(file, `Tool "${name}" does not use the ac_ prefix.`, "Name the tool ac_<verb>."),
    );
  }
  const match = PARAMS_FIELD.exec(body);
  if (match === null) {
    findings.push(
      fault(
        file,
        `Tool "${name}" declares no parameters schema.`,
        "Give parameters an Effect Schema or Tool.EmptyParams.",
      ),
    );
    return findings;
  }
  const rhs = match[1] ?? "";
  if (WEAK_SCHEMA.test(rhs)) {
    findings.push(
      fault(
        file,
        `Tool "${name}" uses an unchecked parameters schema (${rhs.trim()}).`,
        "Replace it with a strict Effect Schema.",
      ),
    );
  }
  return findings;
}

export function findToolSchemaFaults(files: readonly TextFile[]): Finding[] {
  const findings: Finding[] = [];
  for (const file of files) {
    const code = withoutComments(file.text);
    for (const match of code.matchAll(TOOL_MAKE)) {
      const name = match[1];
      if (name === undefined || match.index === undefined) continue;
      const open = code.indexOf("(", match.index);
      const body = code.slice(open + 1, matchingParen(code, open));
      findings.push(...checkToolCall(file.path, name, body));
    }
  }
  return findings;
}
