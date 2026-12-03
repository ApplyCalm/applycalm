import { CircleSlash } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";

/** "Posting closed", muted: it is not a next step, and asks nothing of the person. */
export function PostingMark() {
  const { t } = useTranslation();
  return (
    <span data-posting="" className="flex shrink-0 items-center gap-1 text-small text-ink-muted">
      <Icon icon={CircleSlash} />
      {t("posting.closed")}
    </span>
  );
}
