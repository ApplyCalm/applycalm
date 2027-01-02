// What Phone access does to this computer and to a closed window, as each system does it.
import type { TFunction } from "i18next";
import type { System } from "../background-words.ts";

/** Says too, where a desktop may show no icon, that the app then ends with its window. */
export const awakeWords = (t: TFunction, system: System): string =>
  [
    t("settings.phones.awake"),
    ...(system === "other" ? [t("settings.phones.awakeIcon")] : []),
  ].join(" ");
