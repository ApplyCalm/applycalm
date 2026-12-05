// Rule 26 (MCP half): every Tool.make call in packages/harness-bridge/src/ uses an ac_ string name
// and declares a strict Effect Schema (or Tool.EmptyParams) for parameters, with no Schema.Unknown
// or Schema.Any anywhere in the schema expression or local constants it references.
import { matchingToken, tokenize, type Token } from "./lexer.ts";
import type { Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

export const HARNESS_SRC = "packages/harness-bridge/src/";

function fault(file: string, message: string, fix: string): Finding {
  return { check: "tool-schemas", file, message, fix };
}

const isWord = (token: Token | undefined, text: string): boolean =>
  token?.kind === "word" && token.text === text;
const isPunct = (token: Token | undefined, text: string): boolean =>
  token?.kind === "punct" && token.text === text;

function collectLocalConsts(tokens: readonly Token[]): Map<string, readonly Token[]> {
  const map = new Map<string, readonly Token[]>();
  for (let i = 0; i < tokens.length; i += 1) {
    if (!isWord(tokens[i], "const") || tokens[i + 1]?.kind !== "word") continue;
    const name = tokens[i + 1]?.text ?? "";
    let eq = i + 2;
    while (eq < tokens.length && !isPunct(tokens[eq], "=") && !isPunct(tokens[eq], ";")) eq += 1;
    if (!isPunct(tokens[eq], "=")) continue;
    let depth = 0;
    let end = eq + 1;
    while (end < tokens.length) {
      const cur = tokens[end];
      if (isPunct(cur, "(") || isPunct(cur, "{") || isPunct(cur, "[")) depth += 1;
      else if (isPunct(cur, ")") || isPunct(cur, "}") || isPunct(cur, "]")) depth -= 1;
      else if (depth === 0 && isPunct(cur, ";")) break;
      end += 1;
    }
    map.set(name, tokens.slice(eq + 1, end));
  }
  return map;
}

function findWeakSchema(
  expr: readonly Token[],
  consts: ReadonlyMap<string, readonly Token[]>,
  seen: Set<string>,
): string | undefined {
  for (let i = 0; i < expr.length; i += 1) {
    const token = expr[i];
    if (
      isWord(token, "Schema") &&
      isPunct(expr[i + 1], ".") &&
      (isWord(expr[i + 2], "Unknown") || isWord(expr[i + 2], "Any"))
    ) {
      return `Schema.${expr[i + 2]?.text ?? ""}`;
    }
    if (token?.kind !== "word" || seen.has(token.text)) continue;
    const target = consts.get(token.text);
    if (target === undefined) continue;
    seen.add(token.text);
    const nested = findWeakSchema(target, consts, seen);
    if (nested !== undefined) return nested;
  }
  return undefined;
}

function readValueEnd(tokens: readonly Token[], start: number): number {
  let inner = 0;
  for (let end = start; end < tokens.length; end += 1) {
    const cur = tokens[end];
    if (isPunct(cur, "{") || isPunct(cur, "(") || isPunct(cur, "[")) inner += 1;
    else if (isPunct(cur, "}") || isPunct(cur, ")") || isPunct(cur, "]")) {
      if (inner === 0) return end;
      inner -= 1;
    } else if (inner === 0 && isPunct(cur, ",")) return end;
  }
  return tokens.length;
}

function extractParametersExpr(optionsTokens: readonly Token[]): readonly Token[] | undefined {
  let depth = 0;
  for (let i = 0; i < optionsTokens.length; i += 1) {
    const token = optionsTokens[i];
    if (isPunct(token, "{") || isPunct(token, "(") || isPunct(token, "[")) {
      depth += 1;
      continue;
    }
    if (isPunct(token, "}") || isPunct(token, ")") || isPunct(token, "]")) {
      depth -= 1;
      continue;
    }
    const isParamsKey =
      isWord(token, "parameters") || (token?.kind === "string" && token.text === "parameters");
    if (depth === 1 && isParamsKey && isPunct(optionsTokens[i + 1], ":")) {
      return optionsTokens.slice(i + 2, readValueEnd(optionsTokens, i + 2));
    }
  }
  return undefined;
}

function inspectToolCall(
  file: string,
  argsTokens: readonly Token[],
  consts: ReadonlyMap<string, readonly Token[]>,
): Finding[] {
  const findings: Finding[] = [];
  const first = argsTokens[0];
  const label = first?.kind === "string" ? first.text : "<dynamic>";
  if (first?.kind !== "string" || !first.text.startsWith("ac_")) {
    findings.push(
      fault(
        file,
        `Tool "${label}" must use a static string name starting with ac_.`,
        'Name the tool with a string literal like "ac_<verb>".',
      ),
    );
  }
  const comma = argsTokens.findIndex((t) => isPunct(t, ","));
  const optionsTokens = comma === -1 ? [] : argsTokens.slice(comma + 1);
  if (!isPunct(optionsTokens[0], "{")) {
    findings.push(
      fault(
        file,
        `Tool "${label}" declares no options object with parameters.`,
        "Pass an object literal with an explicit parameters schema.",
      ),
    );
    return findings;
  }
  const paramsExpr = extractParametersExpr(optionsTokens);
  if (paramsExpr === undefined) {
    findings.push(
      fault(
        file,
        `Tool "${label}" declares no parameters schema.`,
        "Give parameters an Effect Schema or Tool.EmptyParams.",
      ),
    );
    return findings;
  }
  const weak = findWeakSchema(paramsExpr, consts, new Set());
  if (weak !== undefined) {
    findings.push(
      fault(
        file,
        `Tool "${label}" uses an unchecked parameters schema (${weak}).`,
        "Replace it with a strict Effect Schema.",
      ),
    );
  }
  return findings;
}

export function findToolSchemaFaults(files: readonly TextFile[]): Finding[] {
  const findings: Finding[] = [];
  for (const file of files) {
    const tokens = tokenize(file.text);
    const consts = collectLocalConsts(tokens);
    for (let i = 0; i < tokens.length; i += 1) {
      if (
        isWord(tokens[i], "Tool") &&
        isPunct(tokens[i + 1], ".") &&
        isWord(tokens[i + 2], "make") &&
        isPunct(tokens[i + 3], "(")
      ) {
        const close = matchingToken(tokens, i + 3, "(", ")");
        findings.push(...inspectToolCall(file.path, tokens.slice(i + 4, close), consts));
      }
    }
  }
  return findings;
}
