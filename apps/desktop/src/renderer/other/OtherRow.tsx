// One application of the other computer in a list: its role, its company, what it needs or how it
// stands, and the way to open it here.
import { AppWindow } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CompanyInitial } from "../applications/CompanyInitial.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { otherJobRoute } from "./other-route.ts";

interface OtherRowProps {
  readonly of: {
    readonly application: string;
    readonly company: string | null;
    readonly role: string | null;
  };
  /** What it needs, or how it stands, a line for each. */
  readonly says: readonly string[];
  /** The button for the one thing to do next on the page. */
  readonly main?: boolean;
}

export function OtherRow({ of: { application, company, role }, says, main }: OtherRowProps) {
  const { t } = useTranslation();
  const name = role ?? company ?? t("start.newApplication");
  return (
    <li
      data-application={application}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
    >
      <CompanyInitial company={company ?? name} />
      <div className="flex min-w-40 flex-1 flex-col gap-0.5 wrap-anywhere">
        <p className="text-body font-medium">
          <bdi>{name}</bdi>
        </p>
        {company === null || role === null ? null : (
          <p className="text-small text-ink-muted">
            <bdi>{company}</bdi>
          </p>
        )}
        {says.map((line) => (
          <p key={line} className="text-small text-ink-muted">
            {line}
          </p>
        ))}
      </div>
      <PageLink
        icon={AppWindow}
        kind={main === true ? "main" : "quiet"}
        to={otherJobRoute(application)}
        words={t("turn.openApplication")}
        detail={name}
      />
    </li>
  );
}
