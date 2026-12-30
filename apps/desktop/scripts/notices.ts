// Writes the folder of licences that goes inside every packed app.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Schema } from "effect";

const desktop = join(dirname(fileURLToPath(import.meta.url)), "..");
const LEGAL_FILE = /^(licen[cs]e|copying|notice|third.?party.?notices)(\.|$)/i;
// A development tool whose own text ends up in the app: Tailwind's base styles.
const BUNDLED_TOOLS = ["tailwindcss"];

// These name the MIT licence and their author in the manifest alone, so they get MIT's own words.
const NAMED_ALONE = ["lazy-val"];

const readManifest = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      name: Schema.String,
      version: Schema.String,
      license: Schema.optional(Schema.String),
      author: Schema.optional(Schema.Unknown),
      dependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)),
    }),
  ),
);

export interface Notice {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly text: string;
}

const manifestOf = (folder: string) =>
  readManifest(readFileSync(join(folder, "package.json"), "utf8"));

/** The folder of package `name` as code in `from` finds it. */
function packageFolder(from: string, name: string): string {
  const folder = join(from, "node_modules", name);
  if (existsSync(join(folder, "package.json"))) return realpathSync(folder);
  const parent = dirname(from);
  if (parent === from) throw new Error(`${name} is not installed.`);
  return packageFolder(parent, name);
}

/** The MIT licence of what `author` made, in the words of this project's own. */
function mitOf(author: string): string {
  const own = readFileSync(join(desktop, "../../LICENSE"), "utf8");
  const terms = own.slice(own.indexOf("Permission is hereby granted")).trim();
  return `MIT License\n\nCopyright (c) ${author}\n\n${terms}`;
}

/** The licence a package ships as a file, or as the last section of its README. */
function licenceText(folder: string, name: string): string {
  const texts = readdirSync(folder)
    .filter((file) => LEGAL_FILE.test(file))
    .map((file) => readFileSync(join(folder, file), "utf8").trim())
    .filter((text) => text !== "");
  if (texts.length > 0) return texts.join("\n\n");
  const readme = readdirSync(folder).find((file) => /^readme\.md$/i.test(file));
  const text = readme === undefined ? "" : readFileSync(join(folder, readme), "utf8");
  const section = /^#+ licen[cs]e\s*$([\s\S]+)/im.exec(text)?.[1]?.trim();
  if (section !== undefined && section !== "") return section;
  const { license, author } = manifestOf(folder);
  if (NAMED_ALONE.includes(name) && license === "MIT" && typeof author === "string")
    return mitOf(author);
  throw new Error(`${name} ships no licence text.`);
}

/** Each package from outside this project that `root` or a package under it depends on. */
export function bundledNotices(root: string, tools: readonly string[] = BUNDLED_TOOLS): Notice[] {
  const notices = new Map<string, Notice>();
  const visited = new Set<string>();
  const visit = (folder: string): void => {
    if (visited.has(folder)) return;
    visited.add(folder);
    const { name, version, license, dependencies } = manifestOf(folder);
    if (!name.startsWith("@applycalm/")) {
      const text = licenceText(folder, name);
      notices.set(`${name}@${version}`, { name, version, license: license ?? "see below", text });
    }
    for (const dependency of Object.keys(dependencies ?? {}))
      visit(packageFolder(folder, dependency));
  };
  visit(realpathSync(root));
  for (const tool of tools) visit(packageFolder(root, tool));
  return [...notices.values()].toSorted((a, b) => a.name.localeCompare(b.name, "en"));
}

const RULE = "=".repeat(78);

function noticesFile(notices: readonly Notice[]): string {
  const sections = notices.map(
    ({ name, version, license, text }) => `${RULE}\n${name} ${version} (${license})\n\n${text}\n`,
  );
  return [
    "ApplyCalm includes these packages. Each keeps its own licence.",
    "Electron and Chromium list theirs in LICENSE.electron.txt and LICENSES.chromium.html.\n",
    ...sections,
  ].join("\n");
}

/** Writes the licences of everything a packed app holds into `folder`. */
export function writeNotices(folder: string): void {
  mkdirSync(folder, { recursive: true });
  const copy = (from: string, name: string) => copyFileSync(from, join(folder, name));
  copy(join(desktop, "../../LICENSE"), "LICENSE.txt");
  copy(join(desktop, "packaging/photo-decoder.txt"), "PHOTO-DECODER.txt");
  copy(join(desktop, "packaging/gpl-3.0.txt"), "GPL-3.0.txt");
  copy(join(packageFolder(desktop, "heic-to"), "LICENSE"), "LGPL-3.0.txt");
  writeFileSync(join(folder, "THIRD-PARTY-NOTICES.txt"), noticesFile(bundledNotices(desktop)));
}
