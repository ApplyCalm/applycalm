// Removing a row of My profile: the Remove at a form's foot, and the dialog that asks first. The
// owner chose on 2026-12-02 that the dialog names what goes and the CVs that lose it, and that a
// removal cannot be undone. A CV's form removes the CV with the same button and dialog.
import { Trash2 } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CvUse } from "../../shared/profile.ts";
import { Button, ConfirmDialog } from "@applycalm/ui";

/** Removes a row of the profile by its id, unless it changed since the page read it. Undefined on a preview page, which removes nothing. */
export type Remove = ((id: string) => Promise<void>) | undefined;

/** What an edit form needs to offer Remove. */
export interface Removing {
  readonly remove: Remove;
  /** Each CV and the rows it shows, so the dialog can name the CVs that lose a row. */
  readonly cvs: readonly CvUse[];
  /** What the row is called now, with the company of a job. */
  readonly called: { readonly name: string; readonly company: string };
  /** The entries under the row now, when it is a job. */
  readonly entries: Named;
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

interface AskedRemovalProps {
  readonly label: string;
  readonly title: string;
  /** Undefined on a preview page, which removes nothing. */
  readonly remove: (() => Promise<void>) | undefined;
  readonly asked: boolean;
  /** What goes and what stays, which the dialog says. */
  readonly children: ReactNode;
}

/** The Remove at the foot of an edit form, which asks in a dialog before it removes. */
export function AskedRemoval({ label, title, remove, asked, children }: AskedRemovalProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(asked);
  const [failed, setFailed] = useState(false);
  // A second Remove while the first still runs would ask the main process twice.
  const busy = useRef(false);
  function confirm(): void {
    setOpen(false);
    if (remove === undefined || busy.current) return;
    busy.current = true;
    setFailed(false);
    remove()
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
        {children}
        <p className="text-ink-muted">{t("remove.final")}</p>
      </ConfirmDialog>
    </div>
  );
}

/** The Remove of a row of My profile, whose dialog names what goes with it. */
export function Removal({ removing, id, label, title, entries = [] }: RemovalProps) {
  const { t } = useTranslation();
  const { remove, asked } = removing;
  const rows = new Set([id, ...entries.map((entry) => entry.id)]);
  const losing = removing.cvs.filter((cv) => cv.rows.some((row) => rows.has(row)));
  return (
    <AskedRemoval
      label={label}
      title={title}
      remove={remove === undefined ? undefined : () => remove(id)}
      asked={asked}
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
    </AskedRemoval>
  );
}
