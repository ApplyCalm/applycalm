import type { Renaming } from "@applycalm/ui";
import {
  AppWindow,
  Archive,
  Copy,
  FileText,
  GitFork,
  MailOpen,
  PenLine,
  Pin,
  PinOff,
  Trash2,
} from "lucide-react";
import type { TFunction } from "i18next";
import { use, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { APPLICATION_NAME_MAX } from "../../shared/threads.ts";
import { atWork, hrefOf, listedOf } from "../applications/live-record.ts";
import { ChoicesContext } from "../choices.ts";
import { isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Listed } from "../preview/model.ts";
import { copyId } from "./copied-id.ts";
import { CommandDismissed } from "./covered.ts";
import { useFrameData } from "./frame-data.ts";
import type { Command } from "./Commands.tsx";
import { archive, type AskedKind, AskJob, type NamedJob, useSaveJob } from "./job-changes.tsx";
import { followUpItems } from "./follow-up-items.ts";
import { fork, pin } from "./job-saves.ts";
import { workingRows } from "./line-rows.ts";
import { moveItems } from "./move-items.ts";
import { PageAddressContext } from "./page-address.ts";
import { restItems } from "./rest-items.ts";
import { SaveNotice } from "./SaveNotice.tsx";
import { markUnread } from "./visits.ts";
import { whyNoCopy } from "./why-no-copy.ts";

export function returnToRow(anchor: HTMLElement) {
  if (!anchor.isConnected)
    return document.querySelector<HTMLElement>("[data-part=sidebar-button]") ?? true;
  return anchor;
}

type Asked = NamedJob & { readonly kind: AskedKind; readonly anchor: HTMLElement };

function useAsked() {
  const [job, ask] = useState<Asked>();
  useEffect(() => {
    if (!job) return undefined;
    const moved = () => ask(undefined);
    addEventListener("hashchange", moved);
    return () => removeEventListener("hashchange", moved);
  }, [job]);
  return { job, ask };
}

/** Renames an application in its row, as T3 Code's sidebar renames a thread. */
function useRenaming(save: ReturnType<typeof useSaveJob>): Renaming {
  const { t } = useTranslation();
  const [id, onStart] = useState<string>();
  const job = useTarget(id);
  return {
    id,
    label: t("commands.nameField"),
    maxLength: APPLICATION_NAME_MAX,
    onStart,
    onEnd: (typed) => {
      onStart(undefined);
      const name = typed?.trim();
      if (job === undefined || name === undefined || name === job.role) return;
      const { renameApplication } = window.applycalm;
      void save(job.role, () => renameApplication({ application: job.id, name }));
    },
  };
}

export function useJobActions() {
  const { job, ask: askFirst } = useAsked();
  const { jobFailure } = useFrameData();
  const save = useSaveJob();
  const address = use(PageAddressContext);
  const { askBeforeArchive } = use(ChoicesContext);
  // Deleting always asks, whatever the person chose for archiving.
  const ask = (asked: Asked) => {
    if (asked.kind === "delete" || askBeforeArchive) askFirst(asked);
    else void save(asked.role, () => archive(asked, address));
  };
  const dismissed = use(CommandDismissed);
  const { t } = useTranslation();
  const close = (event: Event) => {
    dismissed?.(event);
    askFirst(undefined);
  };
  const dialog = job ? (
    <AskJob job={job} kind={job.kind} onClose={close} finalFocus={() => returnToRow(job.anchor)} />
  ) : null;
  const failed = jobFailure?.failed;
  const words = failed && t("commands.jobFailed", { role: isolated(failed.role) });
  const notice =
    failed === undefined ? null : (
      <SaveNotice
        onDismiss={() => jobFailure?.set(() => undefined)}
        again={failed.again}
        tries={failed.tries}
      >
        {failed.tries === 0 ? words : t("run.failedAgain", { words })}
      </SaveNotice>
    );
  return { ask, dialog, save, notice, renaming: useRenaming(save) };
}

export type JobActions = Pick<ReturnType<typeof useJobActions>, "ask" | "save" | "renaming">;

function useTarget(id: string | undefined) {
  const { t } = useTranslation();
  const { workingOn, settled = [], search } = useFrameData();
  const active = [...workingOn, ...settled].find((item) => item.id === id);
  const result = search?.found?.rows.find((row) => row.id === id);
  return active ?? (result && listedOf(result, t("start.newApplication")));
}

const visit = (href: string) => () => {
  location.hash = href;
};

const unreadItem = (t: TFunction, id: string): Command => ({
  label: t("record.markUnread"),
  icon: MailOpen,
  keepRow: true,
  run: () => markUnread(id),
});

const renameItem = (t: TFunction, run: () => void): Command => ({
  label: t("commands.rename"),
  icon: PenLine,
  keepRow: "field",
  run,
});

const copyIdItem = (t: TFunction, id: string): Command => ({
  label: t("commands.copyId"),
  icon: Copy,
  keepRow: true,
  run: () => void copyId(id),
});

/** Makes a copy to try another CV, or says why it can't yet. */
const copyItem = (t: TFunction, job: Listed, run: () => void): Command => ({
  label: t("fork.make"),
  icon: GitFork,
  off: whyNoCopy(t, job),
  run,
});

export function useJobGroup(
  row: { id: string; anchor: HTMLElement } | undefined,
  find: Command,
  { ask, save, renaming }: JobActions,
) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { base, threads, searches, now, workingOn, line } = useFrameData();
  const address = use(PageAddressContext);
  const job = useTarget(row?.id);
  const label = job?.company.trim() || job?.role.trim() || t("frame.workingOn");
  const items: Command[] = [];
  if (!job || !row) return { label, items };
  const application = job.id;
  const live = atWork(job.status);
  const href = base === "#" ? hrefOf(job) : base + "workspace/" + application;
  if (live) items.push(find);
  items.push({
    id: application,
    label: t("commands.open"),
    icon: AppWindow,
    run: visit(href),
  });
  if (threads === undefined) return { label, items };
  const state = threads.find((item) => item.applicationId === application);
  const pinned = state?.pinned ?? false;
  const saved = (change: () => Promise<unknown>) => void save(job.role, change);
  if (live)
    items.push({
      label: t("commands.record"),
      icon: FileText,
      run: visit("#applications/" + application),
    });
  items.push(
    {
      label: pinned ? t("record.unpin") : t("record.pin"),
      icon: pinned ? PinOff : Pin,
      keepRow: true,
      run: () => saved(() => pin(job, !pinned)),
    },
    ...restItems({ t, locale, now, job, state, save: saved }),
    ...followUpItems({ t, locale, job, save: saved }),
    renameItem(t, () => renaming.onStart(application)),
    ...(workingRows(workingOn, line).some(({ id }) => id === application)
      ? [unreadItem(t, application)]
      : []),
    ...moveItems({ t, job, searches, now: state?.searchId ?? null, save: saved }),
    copyIdItem(t, application),
    copyItem(t, job, () => saved(() => fork(job, address))),
  );
  const asks = (kind: AskedKind) => () =>
    ask({ kind, id: job.id, role: job.role, company: job.company, anchor: row.anchor });
  if (job.status !== "archived")
    items.push({ label: t("commands.archive"), icon: Archive, run: asks("archive") });
  items.push({ label: t("commands.deleteAsk"), icon: Trash2, danger: true, run: asks("delete") });
  return { label, items };
}
