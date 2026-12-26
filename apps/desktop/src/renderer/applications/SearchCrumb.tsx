import { FOCUS, Icon } from "@applycalm/ui";
import { Folder } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "../frame/frame-data.ts";
import { searchOf } from "../frame/search-groups.ts";
import { searchHref } from "./search-route.ts";

/**
 * The job search over a header's title, which opens its applications, as T3 Code's header names
 * the project before the thread. Nothing stands there for an application in none.
 */
export function SearchCrumb({ search }: { readonly search: string | null }) {
  const { t } = useTranslation();
  const known = useFrameData().searches?.find(({ id }) => id === search);
  if (known === undefined) return null;
  return (
    <nav data-part="search-crumb" aria-label={t("searches.label")} className="flex min-w-0">
      <a
        href={searchHref(known.id)}
        className={`-ms-1 flex h-6 min-w-0 items-center gap-1 rounded-control px-1 text-small text-ink-muted hover:text-ink ${FOCUS}`}
      >
        <Icon icon={Folder} />
        <span dir="auto" title={known.name} className="truncate">
          {known.name}
        </span>
      </a>
    </nav>
  );
}

interface ApplicationCrumbProps {
  readonly application: string;
  /** The job search the page names already. */
  readonly named?: string | undefined;
}

/** The crumb of the job search that holds `application`, unless the page names it already. */
export function ApplicationCrumb({ application, named }: ApplicationCrumbProps) {
  const search = searchOf(useFrameData().threads, application);
  return search === named ? null : <SearchCrumb search={search} />;
}
