// Runs in the copy of the app's source that third-language.test.ts plants a language in, and
// prints what the app's own loaders give for it.
import { cvWords } from "../../src/main/cv-printable.ts";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { menuTemplate } from "../../src/main/menu.ts";
import { startI18n } from "../../src/renderer/i18n.ts";
import { screenLanguages } from "../../src/renderer/language-names.ts";
import { wordsIn } from "../../src/renderer/preview/model.ts";
import { firstSupportedLanguage, parseSettings } from "../../src/shared/settings.ts";
import { sampleValues } from "./third-language-samples.ts";

// Electron's Node has no page. The loader sets these three on it.
const root = { lang: "", dir: "" };
const page = { documentElement: root, title: "" };
Object.assign(globalThis, { document: page });

const language = firstSupportedLanguage(["fa-IR"]);
const settings = parseSettings({ language: "fa", appearance: "system" });
const onPage = await startI18n(settings.language);
const inMain = await startMainI18n(settings.language);

/** Every key of the page's messages with what it says, each value filled in with a sample. */
function wordsUnder(node: unknown, path: string): [string, string][] {
  if (typeof node === "string")
    return [[path, onPage.t(path, { ...sampleValues(node), defaultValue: "" })]];
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    wordsUnder(value, path === "" ? key : `${path}.${key}`),
  );
}

const menus = (["darwin", "win32"] as const)
  .flatMap((platform) =>
    menuTemplate(inMain.t, platform, { inline: () => undefined, update: () => undefined }),
  )
  .flatMap((item) => [item, ...(Array.isArray(item.submenu) ? item.submenu : [])])
  .filter((item) => item.type !== "separator")
  .map(({ label }) => label ?? null);

process.stdout.write(
  JSON.stringify({
    system: language,
    settings: settings.language,
    page: { lang: root.lang, dir: root.dir, title: page.title },
    choices: screenLanguages(),
    words: Object.fromEntries(wordsUnder(onPage.getResourceBundle(settings.language, "app"), "")),
    agent: wordsIn({ en: "As the agent wrote it", ar: "" }, settings.language),
    cv: cvWords(inMain, "fa").experience,
    menus,
  }),
);
