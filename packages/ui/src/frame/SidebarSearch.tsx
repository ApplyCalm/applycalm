import { CutText } from "../CutText.tsx";
import { SearchField } from "../SearchField.tsx";
import { JobRow, type RowMenu } from "./JobRow.tsx";

/** One application the sidebar's search found, as T3 Code's search result row shows a thread. */
interface SearchRow {
  readonly id: string;
  readonly menuName: string;
  readonly href: string;
  readonly role: string;
  /** When it last changed, already written in the person's language. */
  readonly when: string;
  readonly company: string;
  /** Done with, as a settled thread is in T3 Code, so its row is greyed. */
  readonly settled: boolean;
}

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
    readonly rows: readonly SearchRow[] | undefined;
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

// T3 Code greys a settled thread's title until the pointer is on its row.
const ROLE = {
  open: "font-medium text-ink",
  settled: "text-ink-muted group-hover:text-ink",
} as const;

function Result({ row }: { readonly row: SearchRow }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col text-small">
      <span className="flex items-baseline gap-2">
        <CutText
          data-role=""
          text={row.role}
          className={`min-w-0 flex-1 ${row.settled ? ROLE.settled : ROLE.open}`}
        />
        <span className="min-w-5 shrink-0 text-end text-meta text-ink-muted tabular-nums group-hover:invisible group-focus-within:invisible">
          {row.when}
        </span>
      </span>
      {row.company ? (
        <CutText data-company="" text={row.company} className="min-w-0 text-ink-muted" />
      ) : null}
    </span>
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
  const { name, rows, failed, empty } = search.results;
  const line = failed ?? (rows?.length === 0 ? empty : undefined);
  return (
    <nav aria-label={name} className="mt-5 flex min-h-0 flex-1 flex-col px-2">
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
            compact={!row.company}
            aria-current={row.id === openId ? "page" : undefined}
            data-settled={row.settled ? "" : undefined}
          >
            <Result row={row} />
          </JobRow>
        ))}
      </ul>
    </nav>
  );
}
