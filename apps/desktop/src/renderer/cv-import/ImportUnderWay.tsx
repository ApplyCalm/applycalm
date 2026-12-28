import { FileSearch, WandSparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ImportStatus } from "../../shared/import-state.ts";
import { BUILD_ROUTE } from "../cv-build/build-route.ts";
import { PageLink } from "../workspace/PageLink.tsx";

/** What each status of an import or of a CV built with the agent says, on a page elsewhere. */
export function useUnderWay(): Record<NonNullable<ImportStatus>, string> {
  const { t } = useTranslation();
  return {
    reading: t("import.elsewhereReads"),
    waits: t("import.elsewhereWaits"),
    building: t("cvBuild.elsewhereBuilding"),
    asking: t("cvBuild.elsewhereAsking"),
    build: t("cvBuild.elsewhereBuild"),
  };
}

/** Stands over the CVs, or where an empty page asks for one, while an import or a CV built with the agent is under way. */
export function ImportUnderWay({ status }: { readonly status: NonNullable<ImportStatus> }) {
  const { t } = useTranslation();
  const words = useUnderWay();
  const builds = status !== "reading" && status !== "waits";
  return (
    <div role="status" className="flex flex-col items-start gap-3">
      <p className="text-body">{words[status]}</p>
      <PageLink
        kind="main"
        size="usual"
        icon={builds ? WandSparkles : FileSearch}
        to={builds ? BUILD_ROUTE : "cv/import"}
        words={builds ? t("cvBuild.elsewhereOpen") : t("import.elsewhereOpen")}
      />
    </div>
  );
}
