// Removing a row of My profile: the Remove at a form's foot, and the dialog that asks first. The
// owner chose on 2026-12-02 that the dialog names what goes and the CVs that lose it, and that a
// removal cannot be undone.
import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CvUse } from "../../shared/profile.ts";
import { Button, ConfirmDialog } from "@applycalm/ui";

/** Removes a row of the profile by its id. Undefined on a preview page, which removes nothing. */
export type Remove = ((id: string) => Promise<void>) | undefined;

/** What an edit form needs to offer Remove. */
export interface Removing {
  readonly remove: Remove;
  /** Each CV and the rows it shows, so the dialog can name the CVs that lose a row. */
  readonly cvs: readonly CvUse[];
  /** The address asks for the dialog to be open, as a preview page draws it. */
  readonly asked: boolean;
}

interface RemovalProps {
  readonly removing: Removing;
  /** The row to remove. */
  readonly id: string;
  /** The button's words, such as "Remove job". */
  readonly label: string;
  /** The dialog's question, which names the row. */
  readonly title: string;
  /** The entries that go with a job, by name. */
  readonly entries?: Named;
}

/** What a dialog lists by name, such as the CVs that lose a row. Two of them may share a name. */
export type Named = readonly { readonly id: string; readonly name: string }[];

/** The names a dialog lists. */
export function Names({ named }: { readonly named: Named }) {
  return (
    <ul className="flex list-disc flex-col gap-0.5 ps-5">
      {named.map(({ id, name }) => (
        <li key={id}>
          <bdi>{name}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** The Remove at the foot of an edit form, which asks in a dialog before it removes. */
export function Removal({ removing, id, label, title, entries = [] }: RemovalProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(removing.asked);
  const [failed, setFailed] = useState(false);
  // A second Remove while the first still runs would ask the main process twice.
  const busy = useRef(false);
  const rows = new Set([id, ...entries.map((entry) => entry.id)]);
  const losing = removing.cvs.filter((cv) => cv.rows.some((row) => rows.has(row)));
  function confirm(): void {
    setOpen(false);
    if (removing.remove === undefined || busy.current) return;
    busy.current = true;
    setFailed(false);
    removing
      .remove(id)
      .catch((error: unknown) => {
        // The person sees that nothing was removed. The cause goes to the developer console.
        console.error(error);
        setFailed(true);
      })
      .finally(() => {
        busy.current = false;
      });
  }
  return (
    <div className="flex flex-col items-end gap-2">
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("profile.removeFailed")}
        </p>
      ) : null}
      <Button kind="remove" icon={Trash2} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        confirm={t("remove.confirm")}
        cancel={t("remove.cancel")}
        onConfirm={confirm}
      >
        {entries.length === 0 ? null : (
          <div>
            <p>{t("remove.entries")}</p>
            <Names named={entries} />
          </div>
        )}
        {losing.length === 0 ? (
          <p>{t("remove.noCvs")}</p>
        ) : (
          <div>
            <p>{t("remove.cvs")}</p>
            <Names named={losing} />
          </div>
        )}
        <p className="text-ink-muted">{t("remove.final")}</p>
      </ConfirmDialog>
    </div>
  );
}
