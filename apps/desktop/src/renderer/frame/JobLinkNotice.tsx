import { Button, Icon } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { Link, Unlink } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SENT_MAX } from "../../shared/sent-job.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { type InTheWay, mayOpen, waitsFor } from "../workspace/arrived-link.ts";
import type { WaitingLink } from "./use-job-link.ts";

function wayWords(t: TFunction, way: InTheWay): string {
  const words: Record<InTheWay, string> = {
    setup: t("jobLink.setup"),
    settings: t("jobLink.settings"),
    application: t("jobLink.application"),
    form: t("jobLink.form"),
    words: t("jobLink.words"),
    sending: t("jobLink.sending"),
  };
  return words[way];
}

interface NoticeProps {
  readonly role: "status" | "alert";
  readonly icon: ReactNode;
  readonly title: string;
  readonly children: ReactNode;
  readonly buttons: ReactNode;
}

function Notice({ role, icon, title, children, buttons }: NoticeProps) {
  return (
    <div
      role={role}
      data-part="job-link"
      className="flex shrink-0 items-start gap-3 border-b border-line bg-raised px-4 py-3"
    >
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-body font-medium">{title}</p>
        {children}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-2">{buttons}</div>
    </div>
  );
}

/**
 * A job's link that came from outside the app and waits for the person, or one the app refused. It
 * sits above every pane, so it covers no dialog and no draft (ARCHITECTURE §9).
 */
export function JobLinkNotice({ link, route, draft, open, dismiss, ...meanwhile }: WaitingLink) {
  const { t } = useTranslation();
  const locale = useLocale();
  const close = <Button onClick={dismiss}>{t("errors.dismiss")}</Button>;
  if (link.kind === "refused")
    return (
      <Notice
        role="alert"
        icon={<Icon icon={Unlink} className="mt-0.5 text-danger" />}
        title={t("jobLink.refused")}
        buttons={close}
      >
        <p className="text-small text-ink-muted">
          {t("jobLink.refusedHelp", { max: count(SENT_MAX, locale) })}
        </p>
      </Notice>
    );
  const { address } = link;
  const ways = waitsFor(route, draft, meanwhile);
  return (
    <Notice
      role="status"
      icon={<Icon icon={Link} className="mt-0.5 text-accent" />}
      title={t("jobLink.title")}
      buttons={
        <>
          {mayOpen(ways) ? (
            <Button onClick={() => open(address)}>
              {draft ? t("jobLink.replace") : t("jobLink.open")}
            </Button>
          ) : null}
          {close}
        </>
      }
    >
      <p className="flex text-small">
        <bdi dir="ltr" title={address} className="min-w-0 truncate">
          {address}
        </bdi>
      </p>
      {ways.map((way) => (
        <p key={way} className="text-small text-ink-muted">
          {wayWords(t, way)}
        </p>
      ))}
      {link.later === true ? (
        <p className="text-small text-ink-muted">{t("jobLink.later")}</p>
      ) : null}
    </Notice>
  );
}
