import { Button } from "@applycalm/ui";
import { AppWindow, Archive, FileText, MailOpen, Pin, PinOff, Trash2 } from "lucide-react";
import type { TFunction } from "i18next";
import { use, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { atWork, hrefOf, listedOf } from "../applications/live-record.ts";
import { isolated } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { CommandDismissed } from "./covered.ts";
import { useFrameData } from "./frame-data.ts";
import type { Command } from "./Commands.tsx";
import { type AskedKind, AskJob, type NamedJob, useSaveJob } from "./job-changes.tsx";
import { restItems } from "./rest-items.ts";
import { markUnread } from "./visits.ts";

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

export function useJobActions() {
  const { job, ask } = useAsked();
  const { jobFailure } = useFrameData();
  const save = useSaveJob();
  const dismissed = use(CommandDismissed);
  const { t } = useTranslation();
  const close = (event: Event) => {
    dismissed?.(event);
    ask(undefined);
  };
  const dialog = job ? (
    <AskJob job={job} kind={job.kind} onClose={close} finalFocus={() => returnToRow(job.anchor)} />
  ) : null;
  const notice =
    jobFailure?.role !== undefined ? (
      <div
        role="alert"
        className="flex items-center justify-between gap-3 border-b border-line bg-raised px-4 py-2 text-body text-danger"
      >
        <span className="min-w-0 break-words">
          {t("commands.jobFailed", { role: isolated(jobFailure.role) })}
        </span>
        <Button size="small" onClick={() => jobFailure.setRole(undefined)}>
          {t("errors.dismiss")}
        </Button>
      </div>
    ) : null;
  return { ask, dialog, save, notice };
}

export type JobActions = Pick<ReturnType<typeof useJobActions>, "ask" | "save">;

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

export function useJobGroup(
  row: { id: string; anchor: HTMLElement } | undefined,
  find: Command,
  { ask, save }: JobActions,
) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { base, threads, now, workingOn } = useFrameData();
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
      run: () => {
        void save(job.role, window.applycalm.setPinned({ application, pinned: !pinned }));
      },
    },
    ...restItems({
      t,
      locale,
      now,
      job,
      state,
      save: (operation) => void save(job.role, operation),
    }),
    ...(workingOn.includes(job) ? [unreadItem(t, application)] : []),
  );
  const asks = (kind: AskedKind) => () =>
    ask({ kind, id: job.id, role: job.role, company: job.company, anchor: row.anchor });
  if (job.status !== "archived")
    items.push({ label: t("commands.archive"), icon: Archive, run: asks("archive") });
  items.push({ label: t("commands.deleteAsk"), icon: Trash2, danger: true, run: asks("delete") });
  return { label, items };
}
