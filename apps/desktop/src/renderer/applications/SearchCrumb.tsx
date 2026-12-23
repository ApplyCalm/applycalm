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
    <nav data-part="search-crumb" aria-label={t("searches.label")} className="flex">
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

/** The crumb of the job search that holds `application`. */
export function ApplicationCrumb({ application }: { readonly application: string }) {
  const { threads } = useFrameData();
  return <SearchCrumb search={searchOf(threads, application)} />;
}
