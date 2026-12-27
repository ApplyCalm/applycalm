import { FileSearch } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ImportStatus } from "../../shared/import-state.ts";
import { PageLink } from "../workspace/PageLink.tsx";

/** Stands over the CVs, or where an empty page asks for one, while an import reads or waits. */
export function ImportUnderWay({ status }: { readonly status: NonNullable<ImportStatus> }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex flex-col items-start gap-3">
      <p className="text-body">
        {status === "reading" ? t("import.elsewhereReads") : t("import.elsewhereWaits")}
      </p>
      <PageLink
        kind="main"
        size="usual"
        icon={FileSearch}
        to="cv/import"
        words={t("import.elsewhereOpen")}
      />
    </div>
  );
}
