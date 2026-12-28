import { FileUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Notice } from "../cv-import/RunNotice.tsx";
import { PageLink } from "../workspace/PageLink.tsx";

/** The person's own files are in the CV import, which nothing pushes aside. */
export function ImportOpen() {
  const { t } = useTranslation();
  return (
    <Notice icon={FileUp} iconClass="text-attention" title={t("cvBuild.start.busy")}>
      <div className="mt-2">
        <PageLink to="cv/import" words={t("cvBuild.start.busyOpen")} />
      </div>
    </Notice>
  );
}
