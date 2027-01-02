import CircleCheck from "lucide-react-native/icons/circle-check";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Notice } from "../../parts/Notice.tsx";

/** Says that the application is under Applied, as once its form arrived. */
export function AppliedNotice({ children }: { readonly children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Notice
      icon={CircleCheck}
      tone="success"
      title={t("job.applied.done")}
      help={t("job.applied.doneHelp")}
    >
      {children}
    </Notice>
  );
}
