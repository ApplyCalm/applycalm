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
  /** `event` is what closed it, so a double click stays off the page under it. */
  readonly close: (event: Event) => void;
  readonly kept: KeptDraft;
}

function keptDraft(): KeptDraft {
  let draft = NO_REPORT;
  return {
    get: () => draft,
    set: (next) => {
      draft = next;
    },
  };
}

export const ReportContext = createContext<Reporting>({
  open: false,
  covers: false,
  start: () => undefined,
  close: () => undefined,
  kept: keptDraft(),
});

export function useReporting(): Reporting {
  const [open, setOpen] = useState(false);
  const [kept] = useState(keptDraft);
  const cover = useCommandCover();
  const close = (event: Event) => {
    cover.dismissed(event);
    setOpen(false);
  };
  return { open, covers: open || cover.held, start: () => setOpen(true), close, kept };
}
