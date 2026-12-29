// Whether the person writes a problem report, and what they wrote so far. It lasts until the app
// closes and is saved nowhere (PRIVACY.md).
import { createContext, useState } from "react";
import { useCommandCover } from "../frame/covered.ts";
import { NO_REPORT, type ReportDraft } from "./draft.ts";

/** What the person wrote, kept beside the page so a key they press draws the dialog alone again. */
interface KeptDraft {
  readonly get: () => ReportDraft;
  readonly set: (draft: ReportDraft) => void;
}

export interface Reporting {
  readonly open: boolean;
  /** Whether it keeps the browser's native page away: while open, and for a double click after. */
  readonly covers: boolean;
  readonly start: () => void;
  /**
   * Opens on `draft`, a report the agent asked for, kept under `name` beside the one the person
   * began themselves, so neither takes the other's place. It opens as they left it, or as new once
   * they cleared it or while they changed nothing, so it speaks the language of now.
   */
  readonly startFrom: (name: string, draft: ReportDraft) => void;
  /** `event` is what closed it, so a double click stays off the page under it. */
  readonly close: (event: Event) => void;
  readonly kept: KeptDraft;
}

function keptDraft(first = NO_REPORT): KeptDraft {
  let draft = first;
  return {
    get: () => draft,
    set: (next) => {
      draft = next;
    },
  };
}

/** The person's own report, and each the agent asked for by its name. */
export function keptDrafts() {
  const own = keptDraft();
  const asked = new Map<string, { readonly first: ReportDraft; readonly kept: KeptDraft }>();
  return {
    own,
    of: (name: string, draft: ReportDraft): KeptDraft => {
      const before = asked.get(name);
      const now = before?.kept.get();
      if (before !== undefined && now !== before.first && now !== NO_REPORT) return before.kept;
      const kept = keptDraft(draft);
      asked.set(name, { first: draft, kept });
      return kept;
    },
  };
}

export const ReportContext = createContext<Reporting>({
  open: false,
  covers: false,
  start: () => undefined,
  startFrom: () => undefined,
  close: () => undefined,
  kept: keptDraft(),
});

export function useReporting(): Reporting {
  const [open, setOpen] = useState(false);
  const [drafts] = useState(keptDrafts);
  const [kept, setKept] = useState(drafts.own);
  const cover = useCommandCover();
  const close = (event: Event) => {
    cover.dismissed(event);
    setOpen(false);
  };
  const startOn = (draft: KeptDraft) => {
    setKept(draft);
    setOpen(true);
  };
  return {
    open,
    covers: open || cover.held,
    start: () => startOn(drafts.own),
    startFrom: (name, draft) => startOn(drafts.of(name, draft)),
    close,
    kept,
  };
}
