// The Applications page's job search: the picker beside the search field, and the page's name
// while it shows one job search's applications.
import { Icon, SearchPicker } from "@applycalm/ui";
import { ChevronDown, Folder } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { SavedSearch } from "../../shared/searches.ts";
import { pickerWords } from "../picker-words.ts";

export interface SearchFilterState {
  readonly searches: readonly SavedSearch[];
  /** The job search whose applications the page shows, or undefined for every application. */
  readonly shown: SavedSearch | undefined;
  /** The applications in it. */
  readonly holds: ReadonlySet<string>;
  readonly onPick: (search: string | undefined) => void;
}

// No job search has this value, as each goes by its number.
const ALL = "all";

/** Which applications the list holds: all of them, or one job search's. */
export function SearchFilter({ filter }: { readonly filter: SearchFilterState }) {
  const { t } = useTranslation();
  const { searches, shown, onPick } = filter;
  const all = t("searches.all");
  return (
    <SearchPicker
      part="search-filter"
      label={t("searches.label")}
      triggerClass="inline-flex h-9 min-w-0 max-w-64 items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-body hover:bg-sunken"
      trigger={
        <>
          <Icon icon={Folder} className="text-ink-muted" />
          <span className="min-w-0 truncate">
            <bdi>{shown?.name ?? all}</bdi>
          </span>
          <Icon icon={ChevronDown} className="text-ink-muted" />
        </>
      }
      groups={[
        {
          label: t("searches.label"),
          selected: shown?.id ?? ALL,
          onPick: (value) => onPick(value === ALL ? undefined : value),
          choices: [
            { value: ALL, label: all },
            ...searches.map(({ id, name }) => ({ value: id, label: name })),
          ],
        },
      ]}
      words={pickerWords(t)}
      side="bottom"
      align="end"
      popupClass="mt-1 w-64"
    />
  );
}
