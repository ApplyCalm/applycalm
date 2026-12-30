// Asks before a restart for an update that ends work: agents at work or looking for jobs, pages that wait for the
// person with what is typed there, or a CV import (ARCHITECTURE §9).
import type { MessageBoxOptions } from "electron";
import type { i18n } from "i18next";
import type { Settings } from "../shared/settings.ts";
import type { KeptImport } from "./cv-import-kept.ts";
import { inDigits } from "./notice-words.ts";

export interface EndsWork {
  /** How many applications agents work on. */
  readonly working: number;
  /** Whether an agent looks for jobs. */
  readonly looks: boolean;
  /** How many pages wait for the person, such as a filled form. */
  readonly pages: number;
  readonly loses: ReturnType<KeptImport["loses"]>;
}

/** The question, or undefined when a restart ends nothing. The Return and Escape keys stay. */
export function updateAsk(
  { t }: i18n,
  settings: Pick<Settings, "language" | "digits">,
  { working, looks, pages, loses }: EndsWork,
): MessageBoxOptions | undefined {
  const lines = [
    ...(working > 0
      ? [t("updating.working", { count: working, applications: inDigits(working, settings) })]
      : []),
    ...(looks ? [t("updating.looking")] : []),
    ...(pages > 0
      ? [t("updating.pages", { count: pages, applications: inDigits(pages, settings) })]
      : []),
    ...(loses === "reading" ? [t("updating.reading")] : []),
    ...(loses === "review" ? [t("updating.review")] : []),
  ];
  if (lines.length === 0) return undefined;
  return {
    type: "warning",
    message: t("updating.title", { product: t("product") }),
    detail: lines.join("\n\n"),
    buttons: [t("updating.stay"), t("updating.restart")],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
}
