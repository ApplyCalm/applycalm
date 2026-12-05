// Rule 24: every colour/theme custom property in light :root has a matching dark :root value,
// and every dark :root custom property has a matching light :root value.
import type { Finding } from "./lib.ts";

export const THEME_STYLESHEET = "packages/ui/src/styles.css";

function fault(file: string, message: string, fix: string): Finding {
  return { check: "theme-tokens", file, message, fix };
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function matchingBrace(source: string, open: number): number {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") depth -= 1;
    if (depth === 0) return i;
  }
  return source.length;
}

function customProperties(block: string): Set<string> {
  const props = new Set<string>();
  for (const match of block.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)) {
    const name = match[1];
    if (name !== undefined) props.add(name);
  }
  return props;
}

function extractDarkRoot(css: string): { readonly darkBody: string; readonly withoutDark: string } {
  const mediaMatch = /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)\s*\{/.exec(css);
  if (mediaMatch === null || mediaMatch.index === undefined) {
    return { darkBody: "", withoutDark: css };
  }
  const open = mediaMatch.index + mediaMatch[0].length - 1;
  const close = matchingBrace(css, open);
  const inner = css.slice(open + 1, close);
  const rootMatch = /:root\b[^{]*\{/.exec(inner);
  let darkBody = "";
  if (rootMatch !== null && rootMatch.index !== undefined) {
    const rootOpen = rootMatch.index + rootMatch[0].length - 1;
    darkBody = inner.slice(rootOpen + 1, matchingBrace(inner, rootOpen));
  }
  const withoutDark = `${css.slice(0, mediaMatch.index)}${css.slice(close + 1)}`;
  return { darkBody, withoutDark };
}

function extractLightRoot(cssWithoutDark: string): string {
  const chunks: string[] = [];
  for (const match of cssWithoutDark.matchAll(/(?:^|[}\s]):root\b[^{]*\{/g)) {
    if (match.index === undefined) continue;
    const open = match.index + match[0].length - 1;
    chunks.push(cssWithoutDark.slice(open + 1, matchingBrace(cssWithoutDark, open)));
  }
  return chunks.join("\n");
}

export function findThemeTokenFaults(file: string, cssText: string): Finding[] {
  const css = stripCssComments(cssText);
  const { darkBody, withoutDark } = extractDarkRoot(css);
  const lightBody = extractLightRoot(withoutDark);
  const light = customProperties(lightBody);
  const dark = customProperties(darkBody);
  const findings: Finding[] = [];
  if (light.size === 0 || dark.size === 0) {
    findings.push(
      fault(
        file,
        "Missing light or dark :root custom property declarations.",
        "Define matching CSS custom properties in both light and dark :root blocks.",
      ),
    );
    return findings;
  }
  for (const token of light) {
    if (!dark.has(token)) {
      findings.push(
        fault(
          file,
          `Token "${token}" has a light value but no dark value.`,
          `Add "${token}" to the @media (prefers-color-scheme: dark) :root block.`,
        ),
      );
    }
  }
  for (const token of dark) {
    if (!light.has(token)) {
      findings.push(
        fault(
          file,
          `Token "${token}" has a dark value but no light value.`,
          `Add "${token}" to the light :root block.`,
        ),
      );
    }
  }
  return findings;
}
