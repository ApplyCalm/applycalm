import { lineOf, withoutComments, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// Rule 25: a screen takes its colours and sizes from the tokens, and its icons from lucide.
const tokenCode =
  /^(?:apps\/[^/]+\/src\/renderer|apps\/mobile\/src|packages\/[^/]+\/src)\/.*\.(?:tsx?|css)$/;
// The one sheet where the tokens' own values are written, and the phone app's, as it has no CSS.
const TOKEN_SHEET = "packages/ui/src/styles.css";
const PHONE_SHEET = "apps/mobile/src/theme/tokens.ts";
// Question 70 allows the provider's own mark on the agent picker.
const PROVIDER_MARKS = "apps/desktop/src/renderer/workspace/ProviderMark.tsx";
const AGENT_PICKER = "apps/desktop/src/renderer/workspace/AgentPicker.tsx";
const markImport = /(?:^|\/)ProviderMark(?:\.[jt]sx?)?(?:[?#]|$)/i;
const paint =
  /\b(?:fill|stroke|stopColor|floodColor|lightingColor|color)\s*[=:]\s*(\{[^}]*\}|"[^"]*"|'[^']*'|[^,;}\s]+)/g;
const ownColour = /^["'](?:currentColor|none)["']$/;
const computedPaint =
  /(?:className\s*=\s*\{|\[\s*(?:fill|stroke|color)\s*:|\b(?:fill|stroke|color)(?=\s*[,}]))/g;
const unnamedExport = /\bexport\b(?!\s+(?:function|const)\s+[A-Z]\w*\b)/g;
const elsewhere =
  /<(?:image|use|foreignObject|feImage|a|pattern|mask|style|animate|set)\b|\burl\s*\(/gi;
// A caller must not be able to replace the drawing with a path or a spread of props.
const dynamicPath = /<path\b[^<>]*(?:\sd\s*=\s*\{|\{\s*\.\.\.)/g;
// A constant like VIEW_BOX can hold the dimensions of a mark.
const component =
  /\b(?:function\s+|const\s+)([A-Z]\w*)\b(?=\s*(?:\(|(?::[^=;]+)?=\s*(?:function\b|(?:React\.)?(?:memo|forwardRef)\b|\([^)]*\)\s*(?::[^=;]+)?=>|\w+\s*=>)))/g;
const paintClass =
  /\b(?:fill|stroke|text)-(?!current\b|none\b)(?:[\w-]+|\[[^\]\s]+\]|\([^)\s]+\))/g;

const hex = String.raw`#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])`;
const colourFunction = String.raw`\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(`;
const colour = new RegExp(`${hex}|${colourFunction}`, "g");
const pixel = /-?(?:\d+\.?\d*|\.\d+)px\b/g;
const svgFile = /[\w.-]+\.svg\b/g;
const handDrawn = /<svg\b/g;
const importFrom = /\b(?:from|import|import\s*\(|require\s*\()\s*["'`]([^"'`]+)["'`]/g;
const declaration = /([\w-]+)\s*:\s*([^;{}]+)/g;
const stringLiteral = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
// A string is read as a style only when it is one, or inside a class's [arbitrary value], so
// made-up text such as "Ticket #4021" passes.
const wholeColour = new RegExp(String.raw`^\s*(?:${hex}|${colourFunction}[^)]*\))\s*$`);
// Lengths are parted by spaces, so a run of digits can be read only one way (CodeQL).
const length = String.raw`-?(?:\d+(?:\.\d*)?|\.\d+)(?:px)?`;
const wholeLengths = new RegExp(String.raw`^\s*${length}(?:\s+${length})*\s*$`);
const arbitraryValue = /\[[^\]\s]*\]/g;
const styleObject = /\bstyle\s*=\s*\{\{[^}]*\}\}/g;

type Kind = "colour" | "pixel" | "drawn" | "set" | "fill";

interface Found {
  readonly offset: number;
  readonly kind: Kind;
  readonly text: string;
}

const WORDS: Record<Kind, string> = {
  colour: "writes a colour, not a token",
  pixel: "writes a pixel value, not a token",
  drawn: "draws an icon by hand",
  set: "takes an icon from another set",
  fill: "leaves the provider mark without the text colour",
};

const ICON_FIX =
  "Use an icon from lucide-react through the `Icon` part of @applycalm/ui, or from lucide-react-native in the phone app.";
const FIXES: Record<Kind, string> = {
  colour: `Use a colour token, such as \`text-ink\` or \`var(--ink)\`. A new colour goes into ${TOKEN_SHEET} with a light and a dark value.`,
  pixel: `Use one of Tailwind's steps, such as \`w-4\`, or a token from ${TOKEN_SHEET}.`,
  drawn: ICON_FIX,
  set: ICON_FIX,
  fill: "Set fill-current on the provider SVG so it follows the picker in both themes.",
};

const found = (text: string, pattern: RegExp, kind: Kind, base: number): Found[] =>
  [...text.matchAll(pattern)].map((match) => ({
    offset: base + match.index,
    kind,
    text: match[0],
  }));

const valueFaults = (value: string, base: number): Found[] => [
  ...found(value, colour, "colour", base),
  ...found(value, pixel, "pixel", base),
];

function sheetFaults(code: string): Found[] {
  return [...code.matchAll(declaration)].flatMap((match) => {
    const value = match[2] ?? "";
    const base = match.index + match[0].length - value.length;
    return [...valueFaults(value, base), ...found(value, svgFile, "drawn", base)];
  });
}

function stringFaults(literal: string, base: number): Found[] {
  const text = literal.replaceAll(/\$\{[^}]*\}/g, (part) => " ".repeat(part.length));
  if (wholeColour.test(text)) return found(text, colour, "colour", base);
  if (wholeLengths.test(text)) return found(text, pixel, "pixel", base);
  // Tailwind writes a space inside an arbitrary value as _, as in m-[3px_auto].
  return [...text.matchAll(arbitraryValue)].flatMap((value) =>
    valueFaults(value[0].replaceAll("_", " "), base + value.index),
  );
}

function iconImport(match: RegExpExecArray, path: string): Found[] {
  const name = match[1] ?? "";
  const offset = match.index + match[0].indexOf(name);
  if (markImport.test(name) && (path !== AGENT_PICKER || !pickerImport(match)))
    return [{ offset, kind: "drawn", text: name }];
  // A path such as "./Icon.tsx" is the project's own code. Only a package can be another set.
  if (/^[./]/.test(name) || !/icon/i.test(name) || name === "lucide-react") return [];
  if (path.startsWith("apps/mobile/") && name.startsWith("lucide-react-native/")) return [];
  return [{ offset, kind: "set", text: name }];
}

// A mark belongs in a JSX tag here. Assigning the import to another name would let it escape the picker.
function pickerImport(match: RegExpExecArray): boolean {
  const before = match.input.slice(0, match.index);
  const binding = /\bimport\s*\{([^}]*)\}\s*$/.exec(before);
  if (!binding?.[1]) return false;
  const names = binding[1].split(",").map((part) => part.trim().split(/\s+/).at(-1));
  const local = new Set(names);
  const rest = before.slice(0, binding.index) + match.input.slice(match.index + match[0].length);
  for (const word of rest.replaceAll(stringLiteral, " ").matchAll(/(<\/?)?([\w$]+)/g)) {
    if (local.has(word[2]) && !word[1]) return false;
  }
  return true;
}

function missingFill(code: string): Found[] {
  return [...code.matchAll(/<svg\b[^>]*>/g)].flatMap((tag) => {
    if (/\sfill\s*=\s*["']currentColor["']/.test(tag[0])) return [];
    const classes = /\sclassName\s*=\s*["']([^"']*)["']/.exec(tag[0]);
    if (classes?.[1]?.split(/\s+/).includes("fill-current")) return [];
    return [{ offset: tag.index, kind: "fill" as const, text: "<svg" }];
  });
}

function markFaults(code: string): Found[] {
  const painted = [...code.matchAll(paint)]
    .filter((match) => !ownColour.test(match[1] ?? ""))
    .map((match) => ({ offset: match.index, kind: "colour" as const, text: match[0] }));
  const others = [...code.matchAll(component)]
    .filter((match) => !(match[1] ?? "").endsWith("Mark"))
    .map((match) => ({
      offset: match.index + match[0].length - (match[1] ?? "").length,
      kind: "drawn" as const,
      text: match[1] ?? "",
    }));
  return [
    ...painted,
    ...found(code, computedPaint, "colour", 0),
    ...found(code, unnamedExport, "drawn", 0),
    // A literal colour inside brackets already has a finding at its own offset.
    ...found(code, paintClass, "colour", 0).filter((item) => item.text.search(colour) < 0),
    ...found(code, elsewhere, "drawn", 0),
    ...found(code, dynamicPath, "drawn", 0),
    ...others,
  ];
}

function codeFaults(code: string, path: string): Found[] {
  const inStrings = [...code.matchAll(stringLiteral)].flatMap((literal) =>
    stringFaults(literal[0].slice(1, -1), literal.index + 1),
  );
  const inStyles = [...code.matchAll(styleObject)].flatMap((style) =>
    valueFaults(style[0], style.index),
  );
  const sets = [...code.matchAll(importFrom)].flatMap((match) => iconImport(match, path));
  const drawn = path === PROVIDER_MARKS ? markFaults(code) : found(code, handDrawn, "drawn", 0);
  const faults = [...inStrings, ...inStyles, ...drawn, ...sets];
  // Report an explicit colour or a forbidden icon before suggesting a missing fill.
  return path === PROVIDER_MARKS && faults.length === 0 ? missingFill(code) : faults;
}

export const isTokenCode = (path: string): boolean =>
  tokenCode.test(path) && path !== TOKEN_SHEET && path !== PHONE_SHEET;

/** Rule 25: no raw colour or pixel value in a screen, and icons from the one set. */
export function findTokenFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => isTokenCode(file.path))
    .flatMap((file) => {
      const code = withoutComments(file.path, file.text);
      const faults = file.path.endsWith(".css") ? sheetFaults(code) : codeFaults(code, file.path);
      // A string inside a style object is read twice, once as a string and once as a style.
      const once = [
        ...new Map(faults.map((fault) => [`${fault.offset} ${fault.kind}`, fault])).values(),
      ];
      return once
        .toSorted((a, b) => a.offset - b.offset)
        .map((fault) => ({
          check: "tokens",
          file: file.path,
          message: `Line ${lineOf(code, fault.offset)} ${WORDS[fault.kind]}: ${fault.text}`,
          fix: FIXES[fault.kind],
        }));
    });
}
