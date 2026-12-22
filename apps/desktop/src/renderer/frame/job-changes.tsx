// The changes of an application the person confirms or that can fail with no screen of its own to
// say so, from the row menu and from the record.
import { ConfirmDialog } from "@applycalm/ui";
import { type ReactNode, use } from "react";
import { useTranslation } from "react-i18next";
import { useFrameData } from "./frame-data.ts";
import { type PageAddress, PageAddressContext } from "./page-address.ts";

/** An application as a question about it names it. */
export interface NamedJob {
  readonly id: string;
  readonly role: string;
  readonly company: string;
}

/** Waits for a change of the application named `role`, and names it in the notice when it fails. */
export function useSaveJob() {
  const { jobFailure } = useFrameData();
  return async (role: string, operation: Promise<unknown>) => {
    try {
      await operation;
    } catch (error) {
      if (!jobFailure) throw error;
      jobFailure.setRole(role);
    }
  };
}

export async function archive(id: string, address: PageAddress) {
  const kept = await window.applycalm.moveApplication({
    application: id,
    status: "archived",
    fromRow: true,
  });
  if (kept && address.current() === "#workspace/" + id) address.go("#applications/" + id);
}

async function deleteJob(id: string, address: PageAddress) {
  // The page leaves the application first, so no screen reads one that is gone.
  if (["#workspace/" + id, "#applications/" + id].includes(address.current()))
    address.go("#applications");
  await window.applycalm.deleteApplication(id);
}

export type AskedKind = "archive" | "delete";

interface AskProps {
  readonly job: NamedJob;
  readonly kind: AskedKind;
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

/** Asks before an application is archived or deleted, and does it once the person says yes. */
export function AskJob({ job, kind, onClose, finalFocus }: AskProps) {
  const { t } = useTranslation();
  const address = use(PageAddressContext);
  const save = useSaveJob();
  const asks: Record<
    AskedKind,
    { title: string; confirm: string; body: ReactNode; run: typeof archive }
  > = {
    archive: {
      title: t("commands.archiveTitle"),
      confirm: t("commands.archive"),
      body: <p>{t("commands.archiveReason")}</p>,
      run: archive,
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
    },
  };
  const { title, confirm, body, run } = asks[kind];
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
        void save(job.role, run(job.id, address));
      }}
    >
      <Named job={job} />
      {body}
    </ConfirmDialog>
  );
}
