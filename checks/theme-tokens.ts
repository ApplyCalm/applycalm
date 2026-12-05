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

/** Collects every `:root` rule body inside a CSS fragment (matching bare `:root` selectors). */
function collectRootBodies(css: string): string {
  const chunks: string[] = [];
  for (const match of css.matchAll(/(?:^|[}\s,])(:root)(?=[\s,{])([^{]*)\{/g)) {
    if (match.index === undefined) continue;
    const open = match.index + match[0].length - 1;
    chunks.push(css.slice(open + 1, matchingBrace(css, open)));
  }
  return chunks.join("\n");
}

/** Splits all `@media` blocks out of `css`, collecting bodies from all dark-scheme media blocks. */
function splitMediaBlocks(css: string): { readonly darkBody: string; readonly topLevel: string } {
  const darkChunks: string[] = [];
  const topParts: string[] = [];
  let cursor = 0;
  const mediaPattern = /@media\s*([^{]+)\{/g;
  for (const match of css.matchAll(mediaPattern)) {
    if (match.index === undefined || match.index < cursor) continue;
    const open = match.index + match[0].length - 1;
    const close = matchingBrace(css, open);
    topParts.push(css.slice(cursor, match.index));
    const condition = (match[1] ?? "").replace(/\s+/g, " ").trim();
    if (/\(\s*prefers-color-scheme\s*:\s*dark\s*\)/.test(condition)) {
      darkChunks.push(collectRootBodies(css.slice(open + 1, close)));
    }
    cursor = close + 1;
  }
  topParts.push(css.slice(cursor));
  return { darkBody: darkChunks.join("\n"), topLevel: topParts.join("\n") };
}

export function findThemeTokenFaults(file: string, cssText: string): Finding[] {
  const css = stripCssComments(cssText);
  const { darkBody, topLevel } = splitMediaBlocks(css);
  const light = customProperties(collectRootBodies(topLevel));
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
          `Add "${token}" to a @media (prefers-color-scheme: dark) :root block.`,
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
