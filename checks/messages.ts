import { blankStrings, tokenize, type Token } from "./lexer.ts";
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
  /** The keys of plural messages, which a call names with a count. */
  readonly plurals: ReadonlySet<string>;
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
  return {
    app,
    language,
    namespace,
    path: file.path,
    ...namedKeys(file.path, language, entries.keys(), findings),
  };
}

function compare(source: Catalog, other: Catalog): Finding[] {
  const missing = [...source.keys].filter((key) => !other.keys.has(key));
  const extra = [...other.keys].filter((key) => !source.keys.has(key));
  const mixed = [...source.keys].filter(
    (key) => other.keys.has(key) && source.plurals.has(key) !== other.plurals.has(key),
  );
  return [
    ...mixed.map((key) => {
      const [here, there] = source.plurals.has(key) ? ["plain", "plural"] : ["plural", "plain"];
      return fault(
        other.path,
        `The key "${key}" is ${there} in English and ${here} here.`,
        "Give it plural forms in every language, or in none.",
      );
    }),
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

/** Each call `pattern` finds in the code itself, and none that a string only writes. */
function callsIn(path: string, text: string, pattern: RegExp) {
  const code = withoutComments(path, text);
  const bare = blankStrings(code);
  return [...code.matchAll(pattern)].filter(({ index }) => bare[index] === "t");
}

/** Every key the code names whole, as `namespace:key`, and a fault for each key built at run time. */
function usedKeys(sources: readonly TextFile[], findings: Finding[]): Set<string> {
  const used = new Set<string>();
  for (const file of sources) {
    const quoted = callsIn(file.path, file.text, quotedCall).map((call) => call[2] ?? "");
    if (callsIn(file.path, file.text, anyCall).length > quoted.length) {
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

/** Whether the object literal that `tokens` starts with has `count` among its own properties. */
function givesCount(tokens: readonly Token[]): boolean {
  let depth = 0;
  for (const [at, { kind, text }] of tokens.entries()) {
    const [before, after] = [tokens[at - 1]?.text ?? "", tokens[at + 1]?.text ?? ""];
    const isKey = ["{", ","].includes(before) && [":", ",", "}"].includes(after);
    if (kind !== "punct" && text === "count" && depth === 1 && isKey) return true;
    if (kind !== "punct") continue;
    if ("{[(".includes(text)) depth += 1;
    else if ("}])".includes(text)) depth -= 1;
    if (depth === 0) return false;
  }
  return false;
}

/** A fault for each call of a plural message with no count, since i18next then shows its bare key. */
function countlessCalls(sources: readonly TextFile[], english: readonly Catalog[]): Finding[] {
  const plurals = new Set(
    english.flatMap((one) => [...one.plurals].map((key) => `${one.namespace}:${key}`)),
  );
  return sources.flatMap(({ path, text }) => {
    const code = withoutComments(path, text);
    return callsIn(path, text, quotedCall).flatMap((call) => {
      const key = call[2] ?? "";
      const name = key.includes(":") ? key : `${DEFAULT_NAMESPACE}:${key}`;
      // The match ends on the comma before the options, or on the bracket of a call with none.
      if (!plurals.has(name)) return [];
      const alone = call[0].endsWith(")");
      const options = alone ? [] : tokenize(code.slice(call.index + call[0].length));
      if (givesCount(options)) return [];
      const why =
        alone || options[0]?.text === "{" ? "gives no count" : "must pass { count } directly";
      const message = `The message "${key}" is plural, and a call of it ${why}.`;
      return [fault(path, message, `Write \`t("${key}", { count })\`.`)];
    });
  });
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

// i18next adds the form to the key: "jobs" with a count reads "jobs_one" or "jobs_other".
const pluralKey = /^(.+)_(zero|one|two|few|many|other)$/;

/**
 * The keys the code names, with a plural message once and without its forms. A language has the
 * forms Intl.PluralRules gives it and no others: two in English, six in Arabic (ARCHITECTURE §12.2).
 */
function namedKeys(path: string, language: string, keys: Iterable<string>, findings: Finding[]) {
  const plain = new Set<string>();
  const plural = new Map<string, Set<string>>();
  for (const key of keys) {
    const [, base, form] = pluralKey.exec(key) ?? [];
    if (base === undefined || form === undefined) plain.add(key);
    else plural.set(base, (plural.get(base) ?? new Set()).add(form));
  }
  const needed: readonly string[] = new Intl.PluralRules(language).resolvedOptions()
    .pluralCategories;
  for (const [base, forms] of plural) {
    const lacks = ["zero", "one", "two", "few", "many", "other"].filter(
      (form) => needed.includes(form) && !forms.has(form),
    );
    if (lacks.length > 0) {
      const message = `The message "${base}" lacks the plural forms ${lacks.join(", ")}.`;
      findings.push(fault(path, message, `Add ${base}_${lacks[0]} and the others.`));
    }
    for (const form of [...forms].filter((has) => !needed.includes(has))) {
      const message = `The message "${base}" has the plural form ${form}, which "${language}" does not use.`;
      findings.push(fault(path, message, `Remove ${base}_${form}.`));
    }
    if (plain.has(base)) {
      const message = `The key "${base}" is a plain message and a plural one.`;
      findings.push(fault(path, message, "Rename one of them."));
    }
  }
  return { keys: new Set([...plain, ...plural.keys()]), plurals: new Set(plural.keys()) };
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
  // An app that calls `t` has messages, also before it has a file of them.
  const calling = sources.map(({ path }) => sourcePath.exec(path)?.[1] ?? "");
  const apps = new Set([...catalogs.map((catalog) => catalog.app), ...calling]);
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
    findings.push(...countlessCalls(appSources, english));
  }
  return findings;
}

export const isMessageFile = (path: string): boolean => messagePath.test(path);
export const isSourceFile = (path: string): boolean => sourcePath.test(path);
