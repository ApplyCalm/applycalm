import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "../../parts/Notice.tsx";
import { STATUS_MARKS } from "../applications/status-marks.ts";

/** Says that the application is under Applied, as its form arrived or the person marked it so. */
export function AppliedNotice({ children }: { readonly children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Notice
      {...STATUS_MARKS.applied}
      title={t("job.applied.done")}
      help={t("job.applied.doneHelp")}
    >
      {children}
    </Notice>
  );
}
