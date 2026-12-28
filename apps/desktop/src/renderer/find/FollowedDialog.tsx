// Which followed employers have their new jobs compared, and who gets them (ARCHITECTURE §6.6). It is
// asked at each press, as other jobs may be new by then.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button, CheckboxField, Dialog, FOCUS, Icon } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { LoaderCircle, RotateCcw, Scale } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import type { FollowedEmployer } from "../../shared/scout.ts";
import type { StartsWith } from "../../shared/shown-agent.ts";
import { listState } from "../employers/list-state.ts";
import { EMPLOYERS_ROUTE, useFollowed } from "../employers/use-followed.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { lookHash } from "./find-route.ts";
import { waitingJobs } from "./followed-ask.ts";
import { canLookAgain } from "./page-list.ts";
import { recipientOf } from "./recipient.ts";
import { type CompareTrouble, useCompare } from "./use-compare.ts";

/** Who gets the jobs and the profile, and that nothing else is asked for them. */
function toldWords(t: TFunction, agent: StartsWith): readonly string[] {
  const { name, vendor, byAccount } = recipientOf(t, agent);
  const unnamed = byAccount
    ? t("findFollowed.codex", { name })
    : t("findFollowed.settings", { name });
  return [
    vendor === undefined ? unnamed : t("findFollowed.vendor", { vendor, name }),
    t("findJobs.site.profile"),
    t("findJobs.site.compared"),
    t("findFollowed.noPage"),
  ];
}

function Trouble({ trouble }: { readonly trouble: CompareTrouble | undefined }) {
  const { t } = useTranslation();
  const words = {
    failed: t("findFollowed.failed"),
    agentChanged: t("findFollowed.agentChanged"),
    nothingNew: t("findFollowed.nothingNew"),
    busy: t("findJobs.here.busy"),
  };
  return (
    <p role="alert" className="text-small text-danger empty:hidden">
      {trouble === undefined ? null : words[trouble.kind]}
      {trouble?.kind === "busy" ? (
        <a
          href={lookHash(trouble.search)}
          className={`ms-1 rounded-chip text-link underline ${FOCUS}`}
        >
          {t("findJobs.here.busyOpen")}
        </a>
      ) : null}
    </p>
  );
}

interface ChoiceProps {
  readonly employers: readonly FollowedEmployer[];
  readonly off: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly onChange: (employer: string, on: boolean) => void;
}

/** The employers with new jobs, each with how many. */
function Choice({ employers, off, disabled, onChange }: ChoiceProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <ul
      aria-label={t("findFollowed.which")}
      className="flex max-h-60 flex-col gap-3 overflow-y-auto rounded-card border border-line p-3"
    >
      {employers.map(({ id, name, waiting }) => (
        <li key={id} className="shrink-0">
          <CheckboxField
            label={
              <>
                <bdi className="text-body font-medium wrap-anywhere">{name}</bdi>
                <span className="ms-2 text-ink-muted">
                  {t("findAgain.waiting", { count: waiting, n: count(waiting, locale) })}
                </span>
              </>
            }
            checked={!off.has(id)}
            disabled={disabled}
            onCheckedChange={(on) => onChange(id, on)}
          />
        </li>
      ))}
    </ul>
  );
}

/** That no employer has a new job, when each list was read last, and where to follow more. */
function NothingWaits({ employers }: { readonly employers: readonly FollowedEmployer[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [openedAt] = useState(() => Date.now());
  return (
    <>
      <p className="text-body">
        {employers.length === 0 ? t("findFollowed.nobody") : t("findFollowed.none")}
      </p>
      {employers.length === 0 ? null : (
        <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto">
          {employers.map((employer) => {
            const { read, problem } = listState(t, employer, locale, openedAt);
            return (
              <li key={employer.id} className="text-small text-ink-muted wrap-anywhere">
                <bdi className="me-1 font-medium text-ink">{employer.name}</bdi>
                {problem ?? read}
              </li>
            );
          })}
        </ul>
      )}
      <PageLink to={EMPLOYERS_ROUTE} words={t("employers.title")} />
    </>
  );
}

function Unread({ again }: { readonly again: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-small text-danger">{t("employers.readFailed")}</p>
      <Button size="small" icon={RotateCcw} onClick={again}>
        {t("findJobs.tryAgain")}
      </Button>
    </div>
  );
}

interface FollowedDialogProps {
  /** Their list, where the question is asked beside it. */
  readonly look?: Look | undefined;
  /** The AI the jobs go to. */
  readonly agent: StartsWith;
  readonly onClose: () => void;
}

/** What the question says once the employers are read. */
function Asks({
  employers,
  look,
  agent,
  children,
}: Omit<FollowedDialogProps, "onClose"> & {
  readonly employers: readonly FollowedEmployer[];
  readonly children: ReactNode;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (waitingJobs({ employers }) === 0) return <NothingWaits employers={employers} />;
  return (
    <>
      {children}
      <div className="flex flex-col gap-2 text-small text-ink-muted">
        {toldWords(t, agent).map((words) => (
          <p key={words}>{words}</p>
        ))}
        {waitingJobs({ employers }) > JOBS_MAX ? (
          <p>{t("findFollowed.most", { max: count(JOBS_MAX, locale) })}</p>
        ) : null}
        {look !== undefined && canLookAgain(look) ? <p>{t("findFollowed.pagesToo")}</p> : null}
      </div>
    </>
  );
}

interface AnswersProps {
  readonly cancel: RefObject<HTMLButtonElement | null>;
  readonly starting: boolean;
  /** How many jobs the press compares, or undefined where no job waits. */
  readonly many: number | undefined;
  readonly onClose: () => void;
  readonly onCompare: () => void;
}

function Answers({ cancel, starting, many, onClose, onCompare }: AnswersProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (many === undefined)
    return (
      <Button ref={cancel} onClick={onClose}>
        {t("findFollowed.close")}
      </Button>
    );
  return (
    <>
      <Button ref={cancel} disabled={starting} onClick={onClose}>
        {t("findJobs.site.no")}
      </Button>
      {starting ? (
        <Button kind="main" disabled aria-busy>
          <Icon icon={LoaderCircle} className="animate-spin motion-reduce:animate-none" />
          {t("findJobs.start.starting")}
        </Button>
      ) : (
        <Button kind="main" icon={Scale} disabled={many === 0} onClick={onCompare}>
          {many === 0
            ? t("findFollowed.compareNone")
            : t("findFollowed.compare", { count: many, n: count(many, locale) })}
        </Button>
      )}
    </>
  );
}

export function FollowedDialog({ look, agent, onClose }: FollowedDialogProps) {
  const { t } = useTranslation();
  const cancel = useRef<HTMLButtonElement>(null);
  const { followed, again } = useFollowed();
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const { starting, trouble, press } = useCompare(look, agent, onClose);
  const employers = followed !== undefined && "employers" in followed ? followed.employers : [];
  const waits = employers.filter(({ waiting }) => waiting > 0);
  const chosen = waits.filter(({ id }) => !off.has(id));
  const many = Math.min(waitingJobs({ employers: chosen }), JOBS_MAX);
  const change = (id: string, on: boolean) =>
    setOff(new Set(on ? [...off].filter((each) => each !== id) : [...off, id]));
  return (
    <Dialog
      open
      narrow
      onClose={() => {
        if (!starting) onClose();
      }}
      focusFirst={cancel}
      title={t("findFollowed.title")}
      footer={
        <Answers
          cancel={cancel}
          starting={starting}
          many={waits.length === 0 ? undefined : many}
          onClose={onClose}
          onCompare={() => void press(chosen.map(({ id }) => id))}
        />
      }
    >
      {followed === undefined ? null : "failed" in followed ? (
        <Unread again={() => void again()} />
      ) : (
        <Asks employers={employers} look={look} agent={agent}>
          <Choice employers={waits} off={off} disabled={starting} onChange={change} />
        </Asks>
      )}
      <Trouble trouble={trouble} />
    </Dialog>
  );
}
