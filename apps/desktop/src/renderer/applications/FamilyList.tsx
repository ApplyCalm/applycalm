import { Dot, FOCUS, Icon } from "@applycalm/ui";
import { GitFork } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Family } from "../../shared/forks.ts";
import { isolated } from "../format.ts";
import { relativeIn } from "../workspace/live-forks.ts";
import { statusMark, statusWord } from "../workspace/words.ts";

/** The applications kept for the job of `id`, each with the CV it goes out with and its status. */
export function FamilyList({ id, forks }: { readonly id: string; readonly forks: Family }) {
  const { t } = useTranslation();
  return (
    <ul data-part="family" className="flex flex-col gap-3 text-body">
      {forks.members.map(({ id: member, cv, status, fork }) => {
        const { name = "", href } = relativeIn(forks, member, t("start.newApplication")) ?? {};
        const mark = statusMark(status);
        return (
          <li key={member} className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 flex-col">
              {member === id ? (
                <span aria-current="true" className="font-medium wrap-anywhere">
                  <bdi>{name}</bdi>
                </span>
              ) : (
                <a
                  href={href}
                  className={`rounded-control underline underline-offset-2 wrap-anywhere ${FOCUS}`}
                >
                  <bdi>{name}</bdi>
                </a>
              )}
              <span className="flex flex-wrap items-center gap-x-2 text-small text-ink-muted">
                <span className="min-w-0 wrap-anywhere">
                  {cv === null ? t("fork.noCv") : t("fork.cv", { name: isolated(cv) })}
                </span>
                {fork ? (
                  <>
                    <Dot />
                    <span className="flex items-center gap-1">
                      <Icon icon={GitFork} />
                      {t("fork.mark")}
                    </span>
                  </>
                ) : null}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-small">
              <Icon icon={mark.icon} className={mark.tone} />
              {statusWord(t, status)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
