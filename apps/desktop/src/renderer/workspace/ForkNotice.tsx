// Over the message box of an application beside others for its job: that one of them was sent, or
// that the agent waits to be asked for the form, with the button that goes on.
import type { TFunction } from "i18next";
import { GitFork } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@applycalm/ui";
import type { Family, ForkNotice as Notice } from "../../shared/forks.ts";
import { isolated } from "../format.ts";
import type { Application } from "../preview/model.ts";
import { relativeIn } from "./live-forks.ts";

function sentLine(t: TFunction, forks: Family, { id, state }: Notice["sent"][number]): string {
  const found = relativeIn(forks, id, t("start.newApplication"));
  if (found === undefined) return state === "sent" ? t("fork.goneSent") : t("fork.goneMaybe");
  const name = isolated(found.name);
  return state === "sent" ? t("fork.sent", { name }) : t("fork.maybeSent", { name });
}

function goOnWord(t: TFunction, { sent, form }: Notice): string {
  if (!form) return t("fork.goOn");
  return sent.length === 0 ? t("fork.fill") : t("fork.fillAnyway");
}

interface NoticeProps {
  readonly id: string;
  readonly forks: Family;
  readonly notice: Notice;
}

function Held({ id, forks, notice }: NoticeProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const { sent, key } = notice;
  const goOn = async () => {
    setState("busy");
    try {
      await window.applycalm.goOnPast({ application: id, key });
      setState("idle");
    } catch (error) {
      // The strip says that nothing changed. The cause goes to the developer console.
      console.error(error);
      setState("failed");
    }
  };
  return (
    <div
      data-part="fork-notice"
      className="mx-4 mb-2 flex flex-wrap items-start gap-x-2 rounded-control border border-dashed border-line-strong py-1 ps-3 pe-1 text-small text-ink-muted"
    >
      <div className="flex flex-1 basis-full items-start gap-2">
        {/* Words of several lines leave the icon level with the first. */}
        <span className="flex h-8 shrink-0 items-center">
          <Icon icon={GitFork} />
        </span>
        <div role="status" className="min-w-0 flex-1 py-1.5 leading-5 text-pretty">
          {sent.map((other) => (
            <p key={other.id ?? "gone"} className="text-ink">
              {sentLine(t, forks, other)}
            </p>
          ))}
          <p>{sent.length === 0 ? t("fork.asksForm") : t("fork.twice")}</p>
          {state === "failed" ? <p className="text-danger">{t("fork.failed")}</p> : null}
        </div>
      </div>
      <div className="ms-auto flex flex-wrap justify-end">
        <Button size="small" kind="plain" disabled={state === "busy"} onClick={() => void goOn()}>
          {goOnWord(t, notice)}
        </Button>
      </div>
    </div>
  );
}

/** The strip of `application`, or nothing while nothing holds it. */
export function ForkNotice({ application }: { readonly application: Application | undefined }) {
  const forks = application?.forks;
  if (application === undefined || forks?.notice === undefined) return null;
  // A notice that changed is a new one to read, with its button as it was.
  return <Held key={forks.notice.key} id={application.id} forks={forks} notice={forks.notice} />;
}
