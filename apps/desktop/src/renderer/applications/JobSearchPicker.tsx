import { Button, SearchPicker } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import type { SavedSearch } from "../../shared/searches.ts";
import { pickerWords } from "../picker-words.ts";

/** Where a record's application may move, and how. */
export interface SearchMoves {
  readonly searches: readonly SavedSearch[];
  /** The job search it is in, or null for none. */
  readonly now: string | null;
  readonly onMove: (search: string | null) => void;
}

// No job search has this value, as each goes by its number.
const NONE = "none";

/** "Move to a job search" on a record, as the sidebar's row menu offers it. */
export function JobSearchPicker({ moves }: { readonly moves: SearchMoves }) {
  const { t } = useTranslation();
  const { searches, now, onMove } = moves;
  return (
    <SearchPicker
      part="job-search"
      label={t("searches.move")}
      triggerClass=""
      render={<Button kind="plain" size="small" />}
      trigger={t("searches.move")}
      groups={[
        {
          label: t("searches.move"),
          selected: now ?? NONE,
          onPick: (value) => onMove(value === NONE ? null : value),
          choices: [
            ...searches.map(({ id, name }) => ({ value: id, label: name })),
            { value: NONE, label: t("searches.none") },
          ],
        },
      ]}
      words={pickerWords(t)}
      side="bottom"
      align="start"
      popupClass="mt-1 w-64"
    />
  );
}
