// What the box says as the window closes and the app goes on without it (window-close.ts).
import type { i18n } from "i18next";

/** Why the app goes on. At least one holds. */
export interface Stays {
  /** Phone access is on. */
  readonly phones: boolean;
  /** The person chose it in Settings. */
  readonly chosen: boolean;
}

/** Where the system shows the icon. */
function icon({ t }: Pick<i18n, "t">, platform: NodeJS.Platform): string {
  if (platform === "darwin") return t("closing.iconMac");
  return platform === "win32" ? t("closing.iconWindows") : t("closing.iconLinux");
}

/** How the person makes a close quit again. */
function quits({ t }: Pick<i18n, "t">, { phones, chosen }: Stays): string {
  if (phones && chosen) return t("closing.quitsBoth");
  return phones ? t("closing.quitsPhones") : t("closing.quits");
}

export function closeWords(text: Pick<i18n, "t">, stays: Stays, platform: NodeJS.Platform) {
  const { t } = text;
  const product = t("product");
  const goesOn = stays.phones ? t("closing.phones") : t("closing.chosen");
  return {
    message: stays.phones ? t("closing.titlePhones", { product }) : t("closing.title", { product }),
    detail: [goesOn, icon(text, platform), quits(text, stays)].join("\n\n"),
  };
}
