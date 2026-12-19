import { Button, ConfirmDialog } from "@applycalm/ui";
import { AppWindow, Archive, Bell, Clock, FileText, Pin, PinOff } from "lucide-react";
import { use, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { atWork, hrefOf, listedOf } from "../applications/live-record.ts";
import { isolated } from "../format.ts";
import { CommandDismissed } from "./covered.ts";
import { PageAddressContext, type PageAddress } from "./page-address.ts";
import { useFrameData } from "./frame-data.ts";
import type { Command } from "./Commands.tsx";

interface Target {
  readonly id: string;
  readonly role: string;
  readonly company: string;
}

async function archive(id: string, address: PageAddress) {
  const kept = await window.applycalm.moveApplication({
    application: id,
    status: "archived",
    fromRow: true,
  });
  if (kept && address.current() === "#workspace/" + id) address.go("#applications/" + id);
}

export function returnToRow(anchor: HTMLElement) {
  if (!anchor.isConnected)
    return document.querySelector<HTMLElement>("[data-part=sidebar-button]") ?? true;
  return anchor;
}

function useArchiveTarget() {
  const [job, ask] = useState<Target & { anchor: HTMLElement }>();
  useEffect(() => {
    if (!job) return undefined;
    const moved = () => ask(undefined);
    addEventListener("hashchange", moved);
    return () => removeEventListener("hashchange", moved);
  }, [job]);
  return { job, ask };
}

export function useJobActions() {
  const { job, ask } = useArchiveTarget();
  const { jobFailure } = useFrameData();
  const address = use(PageAddressContext);
  const save = async (role: string, operation: Promise<unknown>) => {
    try {
      await operation;
    } catch (error) {
      if (!jobFailure) throw error;
      jobFailure.setRole(role);
    }
  };
  const dismissed = use(CommandDismissed);
  const { t } = useTranslation();
  const close = (event: Event) => {
    dismissed?.(event);
    ask(undefined);
  };
  const dialog = job ? (
    <ConfirmDialog
      open
      finalFocus={() => returnToRow(job.anchor)}
      title={t("commands.archiveTitle")}
      confirm={t("commands.archive")}
      cancel={t("commands.cancel")}
      onOpenChange={(open, event) => {
        if (!open) close(event);
      }}
      onConfirm={(event) => {
        close(event);
        void save(job.role, archive(job.id, address));
      }}
    >
      <p className="break-words font-medium">
        <bdi>{job.role}</bdi>
        {job.company ? (
          <span className="block font-normal text-ink-muted">
            <bdi>{job.company}</bdi>
          </span>
        ) : null}
      </p>
      <p>{t("commands.archiveReason")}</p>
    </ConfirmDialog>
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
  const { workingOn, search } = useFrameData();
  const active = workingOn.find((item) => item.id === id);
  const result = search?.found?.rows.find((row) => row.id === id);
  return active ?? (result && listedOf(result, t("start.newApplication")));
}

const visit = (href: string) => () => {
  location.hash = href;
};

export function useJobGroup(
  row: { id: string; anchor: HTMLElement } | undefined,
  find: Command,
  { ask, save }: JobActions,
) {
  const { t } = useTranslation();
  const { base, threads, now } = useFrameData();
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
  const snoozed = state?.snoozedUntil && Date.parse(state.snoozedUntil) > now.getTime();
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
    {
      label: snoozed ? t("record.unsnooze") : t("record.snooze"),
      icon: snoozed ? Bell : Clock,
      keepRow: true,
      run: () => {
        const until = snoozed ? null : new Date(Date.now() + 86400000).toISOString();
        void save(job.role, window.applycalm.setSnoozed({ application, until }));
      },
    },
  );
  if (job.status !== "archived")
    items.push({
      label: t("commands.archive"),
      icon: Archive,
      run: () => ask({ id: job.id, role: job.role, company: job.company, anchor: row.anchor }),
    });
  return { label, items };
}
