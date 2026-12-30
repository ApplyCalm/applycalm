// What the box before a quit that loses work says (ask-before-quit.ts).
import type { MessageBoxOptions } from "electron";
import type { i18n } from "i18next";
import type { Settings } from "../shared/settings.ts";
import { inDigits } from "./notice-words.ts";
import type { EndsWork } from "./update-ask.ts";

interface Loses extends Pick<EndsWork, "loses"> {
  /** How many open pages hold a form someone began. */
  readonly forms: number;
}

/** The question. The Return and Escape keys keep the app open. */
export function quitBox(
  { t }: Pick<i18n, "t">,
  settings: Pick<Settings, "language" | "digits">,
  { forms, loses }: Loses,
): MessageBoxOptions {
  const product = t("product");
  const lines = [
    ...(forms > 0 ? [t("quitting.forms", { count: forms, pages: inDigits(forms, settings) })] : []),
    ...(loses === "reading" ? [t("quitting.reading")] : []),
    ...(loses === "review" ? [t("quitting.review")] : []),
  ];
  return {
    type: "warning",
    message: forms > 0 ? t("quitting.titleForms", { product }) : t("quitting.title"),
    detail: lines.join("\n\n"),
    buttons: [
      forms === 0 && loses === "review"
        ? t("quitting.stayReview")
        : t("quitting.stay", { product }),
      t("menu.quit", { product }),
    ],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
}
