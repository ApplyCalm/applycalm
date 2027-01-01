import { SearchField } from "../SearchField.tsx";
import { JobRow, type RowMenu } from "./JobRow.tsx";
import { QuietJob, type QuietRow } from "./QuietJob.tsx";

/** The search at the top of the sidebar, over every application (Question 117). */
export interface SidebarSearch {
  readonly label: string;
  readonly placeholder: string;
  /** The name of the button that empties the field. */
  readonly clear: string;
  readonly query: string;
  readonly maxLength: number;
  readonly onQuery: (query: string) => void;
  readonly results: {
    /** The list's name, read aloud. */
    readonly name: string;
    /** Undefined while the search runs. */
    readonly rows: readonly QuietRow[] | undefined;
    /** Said in place of the rows of a search that takes a while. */
    readonly searching: string | undefined;
    /** Said in place of the rows when the search failed. */
    readonly failed: string | undefined;
    /** Said in place of the rows when nothing matched. */
    readonly empty: string;
  };
}

/** Whether the search holds words, so its results stand in place of Working on. */
export const searching = (search: SidebarSearch | undefined): search is SidebarSearch =>
  search !== undefined && search.query.trim() !== "";

/** The field, under the product's name, as T3 Code's sits at the top of its sidebar. */
export function SidebarSearchField({ search }: { readonly search: SidebarSearch }) {
  return (
    <div className="px-4 pb-2">
      <SearchField
        label={search.label}
        placeholder={search.placeholder}
        value={search.query}
        maxLength={search.maxLength}
        onChange={search.onQuery}
        size="small"
        clearName={search.clear}
      />
    </div>
  );
}

interface ResultsProps {
  readonly menu: RowMenu | undefined;
  readonly search: SidebarSearch;
  /** The application open in the Workspace or beside the Applications list. */
  readonly openId: string | undefined;
  readonly onPick: (() => void) | undefined;
}

/** One flat list of what the search found, every status in it, in place of Working on. */
export function SearchResults({ search, openId, onPick, menu }: ResultsProps) {
  const { name, rows, searching: runs, failed, empty } = search.results;
  const line = failed ?? runs ?? (rows?.length === 0 ? empty : undefined);
  return (
    <nav aria-label={name} className="mt-5 flex min-h-26 flex-1 flex-col px-2">
      {line === undefined ? null : (
        <p
          role={failed === undefined ? "status" : "alert"}
          className={`px-2 py-1 text-small ${failed === undefined ? "text-ink-muted" : "text-danger"}`}
        >
          {line}
        </p>
      )}
      <ul className="flex min-h-0 flex-col divide-y divide-line overflow-y-auto [scrollbar-width:none]">
        {(failed === undefined ? (rows ?? []) : []).map((row) => (
          <JobRow
            key={row.id}
            row={row}
            menu={menu}
            onPick={onPick}
            compact={!row.company && !row.step}
            aria-current={row.id === openId ? "page" : undefined}
            data-settled={row.settled ? "" : undefined}
          >
            <QuietJob row={row} />
          </JobRow>
        ))}
      </ul>
    </nav>
  );
}
