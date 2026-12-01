import { withoutComments, type Finding } from "./lib.ts";

/** A file by its path in the repository, with its text. */
export interface TextFile {
  readonly path: string;
  readonly text: string;
}

interface Catalog {
  readonly app: string;
  readonly language: string;
  readonly namespace: string;
  readonly path: string;
  readonly keys: ReadonlySet<string>;
}

// English is the source language (ARCHITECTURE §12.2). A key without "namespace:" is in "app".
const SOURCE_LANGUAGE = "en";
const DEFAULT_NAMESPACE = "app";
// Arabic and English ship from the first version (README, principle 7).
const REQUIRED_LANGUAGES = ["en", "ar"];
const messagePath = /^(apps\/[^/]+)\/locales\/([^/]+)\/([^/]+)\.json$/;
const sourcePath = /^(apps\/[^/]+)\/src\/.*\.tsx?$/;
const anyCall = /\bt\s*(?:\?\.\s*)?\(/g;
const quotedCall = /\bt\s*(?:\?\.\s*)?\(\s*(["'])([^"'`]*?)\1\s*[,)]/g;

function fault(file: string, message: string, fix: string): Finding {
  return { check: "messages", file, message, fix };
}

function isMessageObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function leaves(value: unknown, prefix: string, into: Map<string, unknown>): void {
  // An empty object stands where a message should be, so it is reported as one with no text.
  if (!isMessageObject(value) || (prefix !== "" && Object.keys(value).length === 0)) {
    into.set(prefix, value);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    leaves(child, prefix === "" ? key : `${prefix}.${key}`, into);
  }
}

function textFaults(path: string, entries: Map<string, unknown>): Finding[] {
  const findings: Finding[] = [];
  for (const [key, message] of entries) {
    if (typeof message !== "string") {
      findings.push(fault(path, `The key "${key}" holds no text.`, "Give it a message in quotes."));
    } else if (message.trim() === "") {
      findings.push(fault(path, `The key "${key}" has an empty message.`, "Write the message."));
    }
  }
  return findings;
}

function readCatalog(file: TextFile, findings: Finding[]): Catalog | undefined {
  const match = messagePath.exec(file.path);
  const [app, language, namespace] = [match?.[1], match?.[2], match?.[3]];
  if (app === undefined || language === undefined || namespace === undefined) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(file.text);
  } catch {
    findings.push(fault(file.path, "The file is not valid JSON.", "Correct the JSON."));
    return undefined;
  }
  if (!isMessageObject(value)) {
    findings.push(
      fault(file.path, "The file holds no object of messages.", "Write an object of keys."),
    );
    return undefined;
  }
  const entries = new Map<string, unknown>();
  leaves(value, "", entries);
  findings.push(...textFaults(file.path, entries));
  return { app, language, namespace, path: file.path, keys: new Set(entries.keys()) };
}

function compare(source: Catalog, other: Catalog): Finding[] {
  const missing = [...source.keys].filter((key) => !other.keys.has(key));
  const extra = [...other.keys].filter((key) => !source.keys.has(key));
  return [
    ...missing.map((key) =>
      fault(other.path, `The key "${key}" is missing.`, "Add the key with its translation."),
    ),
    ...extra.map((key) =>
      fault(
        other.path,
        `The key "${key}" is not in the English file.`,
        "Remove it, or add it to English first.",
      ),
    ),
  ];
}

/** Every key the code names whole, as `namespace:key`, and a fault for each key built at run time. */
function usedKeys(sources: readonly TextFile[], findings: Finding[]): Set<string> {
  const used = new Set<string>();
  for (const file of sources) {
    const code = withoutComments(file.text);
    const quoted = [...code.matchAll(quotedCall)].map((call) => call[2] ?? "");
    if ([...code.matchAll(anyCall)].length > quoted.length) {
      findings.push(
        fault(
          file.path,
          "A key is built at run time. Name each key whole, in quotes.",
          'Write `t("some.key")`.',
        ),
      );
    }
    for (const key of quoted) used.add(key.includes(":") ? key : `${DEFAULT_NAMESPACE}:${key}`);
  }
  return used;
}

function usageFaults(english: readonly Catalog[], used: ReadonlySet<string>): Finding[] {
  const findings: Finding[] = [];
  const known = new Set(
    english.flatMap((catalog) => [...catalog.keys].map((key) => `${catalog.namespace}:${key}`)),
  );
  for (const catalog of english) {
    const unused = [...catalog.keys].filter((key) => !used.has(`${catalog.namespace}:${key}`));
    findings.push(
      ...unused.map((key) =>
        fault(catalog.path, `No code uses the key "${key}".`, "Remove it from every language."),
      ),
    );
  }
  for (const name of [...used].filter((key) => !known.has(key))) {
    const key = name.startsWith(`${DEFAULT_NAMESPACE}:`)
      ? name.slice(DEFAULT_NAMESPACE.length + 1)
      : name;
    findings.push(
      fault(
        "apps",
        `The code uses the key "${key}", which the English file lacks.`,
        "Add it to English and every other language.",
      ),
    );
  }
  return findings;
}

/** A fault for each English namespace that a language has no file for. A file that cannot be read still counts as there. */
function missingFiles(app: string, english: readonly Catalog[], present: ReadonlySet<string>) {
  const languages = new Set(REQUIRED_LANGUAGES);
  for (const file of present) {
    const match = messagePath.exec(file);
    if (match?.[1] === app && match[2] !== undefined) languages.add(match[2]);
  }
  languages.delete(SOURCE_LANGUAGE);
  return [...languages].flatMap((language) =>
    english
      .map((source) => ({ source, file: `${app}/locales/${language}/${source.namespace}.json` }))
      .filter(({ file }) => !present.has(file))
      .map(({ source, file }) =>
        fault(
          file,
          `The language "${language}" has no file for the namespace "${source.namespace}".`,
          "Write the file, with every English key translated.",
        ),
      ),
  );
}

/** Rule 23: every language has English's keys and no others, none empty, each used, none built. */
export function findMessageFaults(
  messages: readonly TextFile[],
  sources: readonly TextFile[],
): Finding[] {
  const findings: Finding[] = [];
  const catalogs = messages.flatMap((file) => readCatalog(file, findings) ?? []);
  const present = new Set(messages.map((file) => file.path));
  const apps = new Set(catalogs.map((catalog) => catalog.app));
  for (const app of apps) {
    const english = catalogs.filter((c) => c.app === app && c.language === SOURCE_LANGUAGE);
    findings.push(...missingFiles(app, english, present));
    for (const catalog of catalogs.filter((c) => c.app === app && c.language !== SOURCE_LANGUAGE)) {
      const source = english.find((c) => c.namespace === catalog.namespace);
      if (source === undefined) {
        findings.push(
          fault(
            catalog.path,
            "No English file has this namespace.",
            "Write the English file first.",
          ),
        );
      } else findings.push(...compare(source, catalog));
    }
    const appSources = sources.filter((file) => sourcePath.exec(file.path)?.[1] === app);
    findings.push(...usageFaults(english, usedKeys(appSources, findings)));
  }
  return findings;
}

export const isMessageFile = (path: string): boolean => messagePath.test(path);
export const isSourceFile = (path: string): boolean => sourcePath.test(path);
