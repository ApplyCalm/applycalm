import { Icon } from "@applycalm/ui";
import { Check, Plus, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NoCvFrom } from "../cv-import/NoCvFrom.tsx";
import { isolated, listed } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import type { Added } from "./last-added.ts";

const LINE = "text-small text-pretty wrap-anywhere text-ink-muted";

/** What an import saved and what it left out, over the first CV it made, and what fits next. */
export function AddedNote({ names, leftOut, phone }: Added) {
  const { t } = useTranslation();
  const language = useLanguage();
  return (
    <div
      role="status"
      data-part="added"
      className="flex items-start gap-3 rounded-card border border-line bg-raised p-4"
    >
      <Icon icon={Check} className="mt-0.5 text-success" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-body font-medium">{t("cvs.added")}</p>
        <p className={LINE}>
          {t("cvs.addedCvs", { names: listed(names.map(isolated), language) })}
        </p>
        {phone ? <p className={LINE}>{t("cvs.addedPhone")}</p> : null}
        <p className={LINE}>{t("cvs.addedNext")}</p>
        <NoCvFrom files={leftOut} />
        <div className="mt-2 flex flex-wrap gap-2">
          <PageLink icon={Plus} to="workspace/new" words={t("cvs.addedApply")} />
          <PageLink icon={UserRound} to="profile" words={t("cvs.addedProfile")} />
        </div>
      </div>
    </div>
  );
}
