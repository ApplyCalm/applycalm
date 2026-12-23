import { Icon } from "@applycalm/ui";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";

/** "Follow-up due", as a row names the next step of an application that waits on the person. */
export function FollowUpMark({
  size = "text-meta",
}: {
  readonly size?: "text-meta" | "text-small";
}) {
  const { t } = useTranslation();
  return (
    <span data-follow-up="" className={`flex shrink-0 items-center gap-1 ${size} text-ink-muted`}>
      <Icon icon={Bell} className="text-attention" />
      {t("followUp.due")}
    </span>
  );
}
