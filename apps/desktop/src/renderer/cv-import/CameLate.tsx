import { Icon } from "@applycalm/ui";
import { CircleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { isolated, listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";

/** The files the person dropped before the import moved on, which joined no other. */
export function CameLate({ files }: { readonly files: readonly string[] }) {
  const { t } = useTranslation();
  const language = useLanguage();
  if (files.length === 0) return null;
  return (
    <p role="status" data-part="late" className="flex items-start gap-2 text-small">
      <Icon icon={CircleAlert} className="mt-0.5 text-attention" />
      <span className="min-w-0 text-pretty wrap-anywhere">
        {t("import.late", { files: listed(files.map(isolated), language) })}
      </span>
    </p>
  );
}
