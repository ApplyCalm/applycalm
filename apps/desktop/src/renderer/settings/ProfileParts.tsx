// What the browser profiles' Clear data and Remove both show (BrowserProfiles.tsx).
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function Problem({ children }: { readonly children: ReactNode }) {
  return (
    <p role="alert" className="text-small text-danger">
      {children}
    </p>
  );
}

/** The sites with something saved in a profile, which goes with a yes. */
export function SavedSites({ sites }: { readonly sites: readonly string[] }) {
  const { t } = useTranslation();
  if (sites.length === 0) return <p>{t("settings.profiles.removeNone")}</p>;
  return (
    <div className="flex flex-col gap-1">
      <p>{t("settings.profiles.removeSites")}</p>
      <ul className="flex flex-col gap-1 ps-4 font-medium">
        {sites.map((site) => (
          <li key={site} className="wrap-anywhere">
            <bdi dir="ltr">{site}</bdi>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface KeptListProps {
  readonly says: string;
  readonly kept: readonly {
    /** None for a page that is no application's yet. */
    readonly application: string | null;
    readonly name: string | null;
    /** What to do about this one. */
    readonly why?: string;
  }[];
  readonly after?: string;
}

/** The applications that keep a profile as it is, by name. */
export function KeptList({ says, kept, after }: KeptListProps) {
  const { t } = useTranslation();
  const unnamed = (application: string | null) =>
    application === null ? t("settings.profiles.nobodys") : t("settings.profiles.unnamed");
  return (
    <div role="alert" className="flex flex-col gap-1 text-small">
      <p className="text-danger">{says}</p>
      <ul className="flex flex-col gap-1 ps-4">
        {kept.map(({ application, name, why }) => (
          <li key={application} className="wrap-anywhere">
            <bdi className="font-medium">{name ?? unnamed(application)}</bdi>
            {why === undefined ? null : <p className="text-ink-muted">{why}</p>}
          </li>
        ))}
      </ul>
      {after === undefined ? null : <p className="text-ink-muted">{after}</p>}
    </div>
  );
}
