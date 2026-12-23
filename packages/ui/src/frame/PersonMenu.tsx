import { ChevronsUpDown, UserRound } from "lucide-react";
import { Icon } from "../Icon.tsx";
import type { PickerWords } from "../picker-search.tsx";
import { type PickerGroup, SearchPicker } from "../SearchPicker.tsx";

interface PersonMenuProps {
  /** The first letter of the person's name, or undefined before they have a profile. */
  readonly initial: string | undefined;
  readonly name: string;
  readonly groups: readonly PickerGroup[];
  readonly words: PickerWords;
}

/** The person's menu at the foot of the sidebar: the language and the appearance (DESIGN.md). */
export function PersonMenu({ initial, name, groups, words }: PersonMenuProps) {
  return (
    <SearchPicker
      part="person"
      label={name}
      triggerClass="flex h-10 w-full items-center gap-2 rounded-control px-2 text-body hover:bg-lit"
      trigger={
        <>
          <span
            aria-hidden="true"
            className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-meta font-medium text-accent-ink"
          >
            {initial ?? <Icon icon={UserRound} />}
          </span>
          <span className="min-w-0 flex-1 truncate text-start">{name}</span>
          {/* A notice beside the name takes the arrows' place, so the name keeps its room. */}
          <Icon icon={ChevronsUpDown} className="text-ink-muted group-data-notice/foot:hidden" />
        </>
      }
      groups={groups}
      words={words}
      side="top"
      align="start"
      popupClass="w-(--anchor-width) min-w-56"
    />
  );
}
