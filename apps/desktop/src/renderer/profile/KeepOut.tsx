// Keeping an entry out of CVs while a saved CV shows it. The owner chose on 2026-12-07 that the
// save goes through, and that the app first names the CVs that will change and asks.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CvUse } from "../../shared/profile.ts";
import type { EntryInput } from "@applycalm/core/profile-inputs";
import { ConfirmDialog } from "@applycalm/ui";
import { isolated } from "../format.ts";
import { cvsLosing } from "./keep-out.ts";
import { Names } from "./Removal.tsx";

export interface KeepingOut {
  /** Holds a save that takes the entry out of a CV until the person has read which. */
  readonly ask: (input: EntryInput) => boolean;
  /** The save the dialog asks about, which stays while the dialog closes. */
  readonly asking: EntryInput | undefined;
  readonly losing: readonly CvUse[];
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
}

/**
 * The dialog's state on an entry's form. `start` is the save an address asks about, as a preview
 * page draws it.
 */
export function useKeepOut(start: EntryInput | undefined, cvs: readonly CvUse[]): KeepingOut {
  const [asking, setAsking] = useState(start);
  const losing = asking === undefined ? [] : cvsLosing(asking, cvs);
  const [open, setOpen] = useState(losing.length > 0);
  const ask = (input: EntryInput): boolean => {
    if (cvsLosing(input, cvs).length === 0) return false;
    setAsking(input);
    setOpen(true);
    return true;
  };
  return { ask, asking, losing, open, setOpen };
}

interface KeepOutProps {
  readonly keeping: KeepingOut;
  /** Saves the entry, with the CVs the person was told of. */
  readonly send: (input: EntryInput) => void;
}

/** Asks before a save that takes an entry out of the CVs that show it, and names them. */
export function KeepOut({ keeping, send }: KeepOutProps) {
  const { t } = useTranslation();
  const { asking, losing, open, setOpen } = keeping;
  if (asking === undefined) return null;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title={t("keepOut.title", { name: isolated(asking.name) })}
      confirm={t("keepOut.confirm")}
      cancel={t("keepOut.cancel")}
      onConfirm={() => {
        setOpen(false);
        send({ ...asking, losing: losing.map(({ id, name }) => ({ id, name })) });
      }}
    >
      <div>
        <p>{t("keepOut.cvs")}</p>
        <Names named={losing} />
      </div>
      <p className="text-ink-muted">{t("keepOut.final")}</p>
    </ConfirmDialog>
  );
}
