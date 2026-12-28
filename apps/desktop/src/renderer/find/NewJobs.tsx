// What a page the web search listed gave, once it was read, with the way to those jobs past the
// pages that wait.
import { Button } from "@applycalm/ui";
import { ListChecks } from "lucide-react";
import { useTranslation } from "react-i18next";
import { count, isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";

interface NewJobsProps {
  /** The page's own title. */
  readonly title: string;
  readonly count: number;
  readonly onSee: () => void;
}

export function NewJobs({ title, count: many, onSee }: NewJobsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div data-part="new-jobs" className="flex items-center justify-between gap-3">
      <p role="status" className="min-w-0 text-small wrap-anywhere">
        {t("findPages.newJobs", { count: many, n: count(many, locale), page: isolated(title) })}
      </p>
      <Button size="small" icon={ListChecks} onClick={onSee}>
        {many === 1 ? t("findAgain.seeJob") : t("findPages.seeJobs")}
      </Button>
    </div>
  );
}
