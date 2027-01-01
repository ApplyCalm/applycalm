// The list the person opened in the page, which no picture shows. It opens where they clicked.
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { Point } from "@applycalm/core/phone-side/live/lie";
import type { List } from "@applycalm/core/phone-side/live/page-shown";
import { type PickerGroup, SearchPicker } from "@applycalm/ui";
import { useTranslation } from "react-i18next";
import { pickerWords } from "../../picker-words.ts";

interface PageListProps {
  readonly page: LivePage;
  readonly list: List;
  readonly at: Point;
  readonly computer: string;
}

/** The options of `list` under its headings, each known by its place, as two can have one name. */
function groupsOf({ options, chosen }: List, onPick: (value: string) => void): PickerGroup[] {
  const groups: { label: string | undefined; choices: PickerGroup["choices"][number][] }[] = [];
  for (const [at, { label, disabled, group }] of options.entries()) {
    const last = groups.at(-1);
    const choice = { value: String(at), label, disabled };
    if (last !== undefined && last.label === group) last.choices.push(choice);
    else groups.push({ label: group, choices: [choice] });
  }
  const now = String(chosen);
  return groups.map((group) => ({
    ...group,
    selected: group.choices.some(({ value }) => value === now) ? now : null,
    onPick,
  }));
}

export function PageList({ page, list, at, computer }: PageListProps) {
  const { t } = useTranslation();
  return (
    <span
      className="pointer-events-none absolute size-px"
      style={{ insetInlineStart: at.x, top: at.y }}
    >
      <SearchPicker
        open
        // A pick closes the list too, and by then this has no list to close.
        onOpenChange={(open) => open || page.picks(undefined)}
        part="page-list"
        label={t("other.page.list")}
        triggerClass="block size-px opacity-0"
        groups={groupsOf(list, (value) => page.picks(Number(value)))}
        words={pickerWords(t)}
        side="bottom"
        align="start"
        popupClass="w-80 max-w-(--available-width)"
        foot={list.cut ? t("other.page.listCut", { computer }) : undefined}
        // The button the list hangs at goes with it, so the page takes the focus (PageStage.tsx).
        takesFocus={() => true}
      />
    </span>
  );
}
