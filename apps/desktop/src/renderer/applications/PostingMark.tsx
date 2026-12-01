import { CircleSlash } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Listed, Status } from "../preview/model.ts";
import { Icon } from "@applycalm/ui";

const SENT: readonly Status[] = ["applied", "interview", "offer"];

/** The posting closed before the person applied, so the application settled (ARCHITECTURE §6.3). */
export function closedBeforeApplying(
  application: Pick<Listed, "status" | "postingClosed">,
): boolean {
  return application.postingClosed !== undefined && !SENT.includes(application.status);
}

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
