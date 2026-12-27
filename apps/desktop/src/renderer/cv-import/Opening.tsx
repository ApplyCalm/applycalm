import { Icon } from "@applycalm/ui";
import { LoaderCircle } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Files the person added are on their way into the list. */
export function Opening() {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex items-center gap-2 text-small text-ink-muted">
      {t("import.opening")}
      {/* After the words, as a turning mark at the line's start would leave the column's edge. */}
      <Icon icon={LoaderCircle} className="animate-spin text-link motion-reduce:animate-none" />
    </p>
  );
}
