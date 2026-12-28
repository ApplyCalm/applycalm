// What waits for the person in no other place of Your turn, such as a sign-in, a CV to add or an
// agent that stopped. Each names its step and opens the application, which has the button for it.
import { AppWindow } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CompanyInitial } from "../applications/CompanyInitial.tsx";
import { NextStep } from "../applications/NextStep.tsx";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { CARD } from "../workspace/Cards.tsx";
import { PageLink } from "../workspace/PageLink.tsx";

export function OtherSteps({ rows }: { readonly rows: readonly WaitingJob[] }) {
  const { t } = useTranslation();
  return (
    <ul className={`${CARD} flex flex-col divide-y divide-line`}>
      {rows.map((row) => (
        <li
          key={row.id}
          data-application={row.id}
          data-kept=""
          className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
        >
          <CompanyInitial company={row.company} />
          <div className="flex min-w-40 flex-1 flex-col gap-0.5 wrap-anywhere">
            <p className="text-body font-medium">
              <bdi>{row.role}</bdi>
            </p>
            {row.company === "" ? null : (
              <p className="text-small text-ink-muted">
                <bdi>{row.company}</bdi>
              </p>
            )}
            <NextStep application={row} />
          </div>
          <PageLink icon={AppWindow} to={`workspace/${row.id}`} words={t("turn.openApplication")} />
        </li>
      ))}
    </ul>
  );
}
