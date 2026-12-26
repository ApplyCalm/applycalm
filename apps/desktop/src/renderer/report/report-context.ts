// Whether the person writes a problem report, and what they wrote so far. It lasts until the app
// closes and is saved nowhere (PRIVACY.md).
import { createContext, useState } from "react";
import { NO_REPORT, type ReportDraft } from "./draft.ts";

/** What the person wrote, kept beside the page so a key they press draws the dialog alone again. */
interface KeptDraft {
  readonly get: () => ReportDraft;
  readonly set: (draft: ReportDraft) => void;
}

export interface Reporting {
  readonly open: boolean;
  readonly start: () => void;
  readonly close: () => void;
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
  start: () => undefined,
  close: () => undefined,
  kept: keptDraft(),
});

export function useReporting(): Reporting {
  const [open, setOpen] = useState(false);
  const [kept] = useState(keptDraft);
  return { open, start: () => setOpen(true), close: () => setOpen(false), kept };
}
