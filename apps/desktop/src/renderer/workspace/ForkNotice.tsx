// Over the message box of an application beside others for its job: that one of them was sent, or
// that the agent waits to be asked for the form, with the button that goes on.
import type { TFunction } from "i18next";
import { CircleAlert, GitFork } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon } from "@applycalm/ui";
import type { Family, ForkNotice as Notice } from "../../shared/forks.ts";
import type { Application } from "../preview/model.ts";
import { draftField } from "./draft-field.ts";
import { relativeIn } from "./live-forks.ts";
import { OFF, useAction } from "./use-action.ts";

interface SentProps {
  readonly forks: Family;
  readonly other: Notice["sent"][number];
}

/** Stands for the name in its sentence, where the link goes. */
const NAME = "<name>";

/** Says that another application was sent, or may have been, and opens it by its name. */
function SentLine({ forks, other: { id, state } }: SentProps) {
  const { t } = useTranslation();
  const found = relativeIn(forks, id, t("start.newApplication"));
  const sent = state === "sent";
  if (found === undefined)
    return <p className="text-ink">{sent ? t("fork.goneSent") : t("fork.goneMaybe")}</p>;
  const words = sent ? t("fork.sent", { name: NAME }) : t("fork.maybeSent", { name: NAME });
  const [before, after] = words.split(NAME);
  return (
    <p className="text-ink">
      {before}
      <a
        href={found.href}
        className={`rounded-control underline underline-offset-2 wrap-anywhere ${FOCUS}`}
      >
        <bdi>{found.name}</bdi>
      </a>
      {after}
    </p>
  );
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

/** The button of the strip that stands now, or the message box once none does. */
const stripOrBox = (id: string) =>
  document.querySelector<HTMLElement>("[data-part=fork-notice] button") ?? draftField(id);

function Held({ id, forks, notice }: NoticeProps) {
  const { t } = useTranslation();
  const { sent, key } = notice;
  const { busy, failed, run } = useAction(() => stripOrBox(id));
  const goOn = () => run(() => window.applycalm.goOnPast({ application: id, key }));
  return (
    <div
      data-part="fork-notice"
      className="mx-4 mb-2 flex flex-wrap items-start gap-x-2 gap-y-1 rounded-control border border-dashed border-line-strong py-1 ps-3 pe-1 text-small text-ink-muted"
    >
      <div className="flex flex-1 basis-full items-start gap-2 pe-2">
        {/* Words of several lines leave the icon level with the first. */}
        <span className="flex h-8 shrink-0 items-center">
          {sent.length === 0 ? (
            <Icon icon={GitFork} />
          ) : (
            <Icon icon={CircleAlert} className="text-attention" />
          )}
        </span>
        <div role="status" className="min-w-0 flex-1 py-1.5 leading-5 text-pretty">
          {sent.map((other) => (
            <SentLine key={other.id ?? "gone"} forks={forks} other={other} />
          ))}
          <p>{sent.length === 0 ? t("fork.asksForm") : t("fork.twice")}</p>
          {failed ? <p className="text-danger">{t("fork.failed")}</p> : null}
        </div>
      </div>
      <div className="ms-auto flex flex-wrap justify-end">
        <Button size="small" aria-disabled={busy} className={OFF} onClick={() => void goOn()}>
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
