// A CV's words in a language the app's own screens are not in (ARCHITECTURE §12.4).
import { codeOfTag } from "@applycalm/core/languages";
import sheets from "../../locales/cv-sheet.json" with { type: "json" };

/** The words of a printed CV as the message files hold them, with {{from}} and {{to}} for years. */
type Sheet = Readonly<Record<keyof (typeof sheets)["de"], string>>;

const SHEETS: ReadonlyMap<string, Sheet> = new Map(Object.entries(sheets));

/** The table's words for `language`, by its script or its region before the language alone. */
export function sheetIn(language: string): Sheet | undefined {
  const tag = codeOfTag(language);
  if (tag === undefined) return undefined;
  const { language: base, script = "", region = "" } = new Intl.Locale(tag).maximize();
  // Norwegian's two written forms share these words.
  const code = base === "nb" || base === "nn" ? "no" : base;
  return [`${code}-${script}`, `${code}-${region}`, code]
    .map((one) => SHEETS.get(one))
    .find((sheet) => sheet !== undefined);
}
