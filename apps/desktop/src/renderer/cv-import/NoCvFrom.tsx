import { useTranslation } from "react-i18next";
import { isolated, listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";

/** The files of an import that gave no CV, by name, before its Save and after. */
export function NoCvFrom({ files }: { readonly files: readonly string[] }) {
  const { t } = useTranslation();
  const language = useLanguage();
  if (files.length === 0) return null;
  return (
    <p className="text-small text-pretty wrap-anywhere text-ink-muted">
      {t("import.noCvFrom", { files: listed(files.map(isolated), language) })}
    </p>
  );
}
