// The changes of an application the person confirms or that can fail with no screen of its own to
// say so, from the row menu and from the record.
import { ConfirmDialog } from "@applycalm/ui";
import { type ReactNode, use } from "react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "./frame-data.ts";
import { offerArchive } from "./job-saves.ts";
import { type PageAddress, PageAddressContext } from "./page-address.ts";
import { type Change, type SaveJob, savesTo } from "./save-failure.ts";
import { saySaved } from "./saved-said.ts";
import { undos } from "./undo.ts";

/** An application as a question about it names it. */
export interface NamedJob {
  readonly id: string;
  readonly role: string;
  readonly company: string;
}

/** Makes changes of an application, and offers one that fails again in the notice (save-failure.ts). */
export function useSaveJob(): SaveJob {
  const { jobFailures } = useFrameData();
  // A preview page has no notice, so a failure there rises.
  if (jobFailures === undefined)
    return async (_about, _what, change) => {
      await change();
    };
  return savesTo(jobFailures.set, { focused: () => document.activeElement, saved: saySaved });
}

export async function archive({ id, role }: NamedJob, address: PageAddress) {
  const kept = await window.applycalm.moveApplication({
    application: id,
    status: "archived",
    fromRow: true,
  });
  // A later change of its status stands, so nothing was archived.
  if (!kept) return false;
  const open = address.current() === "#workspace/" + id;
  if (open) address.go("#applications/" + id);
  offerArchive({ id, role }, address, open);
  return true;
}

export async function deleteJob({ id }: Pick<NamedJob, "id">, address: PageAddress) {
  // The page leaves the application first, so no screen reads one that is gone.
  if (["#workspace/" + id, "#applications/" + id].includes(address.current()))
    address.go("#applications");
  await window.applycalm.deleteApplication(id);
  undos.forget(id);
}

export type AskedKind = "archive" | "delete";

interface AskProps {
  readonly job: NamedJob;
  readonly kind: AskedKind;
  /** Makes the change once more, where the question comes before another try of it. */
  readonly again?: (() => Promise<void>) | undefined;
  /** Closes the question, whether the person confirmed it or not. */
  readonly onClose: (event: Event) => void;
  readonly finalFocus?: () => HTMLElement | boolean;
}

function Named({ job }: { readonly job: NamedJob }) {
  return (
    <p className="break-words font-medium">
      <bdi>{job.role}</bdi>
      {job.company ? (
        <span className="block font-normal text-ink-muted">
          <bdi>{job.company}</bdi>
        </span>
      ) : null}
    </p>
  );
}

interface Asks {
  readonly title: string;
  readonly confirm: string;
  readonly body: ReactNode;
  readonly run: (job: NamedJob, address: PageAddress) => Promise<unknown>;
  readonly what: Change;
}

/** Asks before an application is archived or deleted, and does it once the person says yes. */
export function AskJob({ job, kind, again, onClose, finalFocus }: AskProps) {
  const { t } = useTranslation();
  const address = use(PageAddressContext);
  const save = useSaveJob();
  const asks: Record<AskedKind, Asks> = {
    archive: {
      title: t("commands.archiveTitle"),
      confirm: t("commands.archive"),
      body: <p>{t("commands.archiveReason")}</p>,
      run: archive,
      what: "archived",
    },
    delete: {
      title: t("commands.deleteTitle"),
      confirm: t("commands.delete"),
      body: (
        <>
          <p>{t("commands.deleteGoes")}</p>
          <p>{t("commands.deleteStays")}</p>
          <p className="font-medium">{t("remove.final")}</p>
        </>
      ),
      run: deleteJob,
      what: "deleted",
    },
  };
  const { title, confirm, body, run, what } = asks[kind];
  return (
    <ConfirmDialog
      open
      {...(finalFocus ? { finalFocus } : {})}
      title={title}
      confirm={confirm}
      cancel={t("commands.cancel")}
      onOpenChange={(open, event) => {
        if (!open) onClose(event);
      }}
      onConfirm={(event) => {
        onClose(event);
        void (again === undefined ? save(job, what, () => run(job, address)) : again());
      }}
    >
      <Named job={job} />
      {body}
    </ConfirmDialog>
  );
}
