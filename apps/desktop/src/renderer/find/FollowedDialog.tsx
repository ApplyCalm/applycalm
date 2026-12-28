// Which followed employers have their new jobs compared, and who gets them (ARCHITECTURE §6.6). It is
// asked at each press, as other jobs may be new by then.
import { JOBS_MAX } from "@applycalm/core/job-groups";
import { Button, CheckboxField, Dialog, FOCUS, Icon } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { LoaderCircle, RefreshCw, RotateCcw, Scale } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FollowedEmployer } from "../../shared/scout.ts";
import type { StartsWith } from "../../shared/shown-agent.ts";
import { listState } from "../employers/list-state.ts";
import { EMPLOYERS_ROUTE, useFollowed } from "../employers/use-followed.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { lookHash } from "./find-route.ts";
import { isTicked, type TheirList, waitingJobs } from "./followed-ask.ts";
import { recipientOf } from "./recipient.ts";
import { Turning } from "./Turning.tsx";
import { type CompareTrouble, useCompare } from "./use-compare.ts";

/** Who gets the jobs and the profile, and which pages open for the press. */
function toldWords(t: TFunction, agent: StartsWith, pages: boolean): readonly string[] {
  const { name, vendor, byAccount } = recipientOf(t, agent);
  const unnamed = byAccount
    ? t("findFollowed.codex", { name })
    : t("findFollowed.settings", { name });
  return [
    vendor === undefined ? unnamed : t("findFollowed.vendor", { vendor, name }),
    t("findJobs.site.profile"),
    t("findJobs.site.compared"),
    pages ? t("findFollowed.pagesToo") : t("findFollowed.noPage"),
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
  readonly ticked: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly onChange: (employer: string, on: boolean) => void;
}

/** The employers with new jobs, each with how many. */
function Choice({ employers, ticked, disabled, onChange }: ChoiceProps) {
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
            checked={ticked.has(id)}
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
  /** Their list, where the press for more on it asks. */
  readonly list?: TheirList | undefined;
  /** The AI the jobs go to. */
  readonly agent: StartsWith;
  /** The employers they had ticked, where it comes again as another AI is at work than it said. */
  readonly named?: readonly string[] | undefined;
  readonly onClose: () => void;
}

interface AsksProps extends Pick<FollowedDialogProps, "agent"> {
  readonly employers: readonly FollowedEmployer[];
  /** How many new jobs the ticked ones have. */
  readonly ticked: number;
  /** Whether the pages of the list are looked at too. */
  readonly pages: boolean;
  readonly children: ReactNode;
}

/** What the question says once the employers are read. */
function Asks({ employers, ticked, pages, agent, children }: AsksProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (waitingJobs({ employers }) === 0) return <NothingWaits employers={employers} />;
  return (
    <>
      {children}
      <div className="flex flex-col gap-2 text-small text-ink-muted">
        {ticked === 0 && pages ? (
          <p>{t("findFollowed.pagesAlone")}</p>
        ) : (
          toldWords(t, agent, pages).map((words) => <p key={words}>{words}</p>)
        )}
        {ticked > JOBS_MAX ? (
          <p>{t("findFollowed.most", { max: count(JOBS_MAX, locale) })}</p>
        ) : null}
      </div>
    </>
  );
}

interface AnswersProps {
  readonly cancel: RefObject<HTMLButtonElement | null>;
  readonly starting: boolean;
  /** How many jobs the press compares, or undefined where no job waits. */
  readonly many: number | undefined;
  /** Whether the press also looks at pages, so it does that alone with no employer ticked. */
  readonly pages: boolean;
  readonly onClose: () => void;
  readonly onCompare: () => void;
}

function Answers({ cancel, starting, many, pages, onClose, onCompare }: AnswersProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const alone = pages && many === 0;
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
        <Button
          kind="main"
          icon={alone ? RefreshCw : Scale}
          disabled={many === 0 && !pages}
          onClick={onCompare}
        >
          {alone
            ? t("findFollowed.lookAlone")
            : many === 0
              ? t("findFollowed.compareNone")
              : t("findFollowed.compare", { count: many, n: count(many, locale) })}
        </Button>
      )}
    </>
  );
}

/** What the dialog holds: the mark of work, that the employers were not read, or the question. */
function Body({
  followed,
  again,
  children,
}: Pick<ReturnType<typeof useFollowed>, "followed" | "again"> & { readonly children: ReactNode }) {
  const { t } = useTranslation();
  if (followed === undefined)
    return (
      <p role="status" className="flex items-center gap-2 text-small text-ink-muted">
        <Turning />
        {t("findFollowed.loading")}
      </p>
    );
  return "failed" in followed ? <Unread again={() => void again()} /> : children;
}

export function FollowedDialog({ list, agent, named, onClose }: FollowedDialogProps) {
  const { t } = useTranslation();
  const cancel = useRef<HTMLButtonElement>(null);
  const { followed, again } = useFollowed();
  const [picks, setPicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const { starting, trouble, press } = useCompare(list, agent, onClose);
  const pages = list?.pages === true;
  const isRead = followed !== undefined && "employers" in followed;
  const employers = isRead ? followed.employers : [];
  const waits = employers.filter(({ waiting }) => waiting > 0);
  const chosen = waits.filter(({ id }) => isTicked(id, picks, named));
  const ticked = waitingJobs({ employers: chosen });
  const many = waits.length === 0 ? undefined : Math.min(ticked, JOBS_MAX);
  return (
    <Dialog
      open
      narrow
      onClose={() => {
        if (!starting) onClose();
      }}
      focusFirst={cancel}
      title={isRead && waits.length === 0 ? t("findFollowed.titleNone") : t("findFollowed.title")}
      footer={
        <Answers
          cancel={cancel}
          starting={starting}
          many={many}
          pages={pages}
          onClose={onClose}
          onCompare={() => void press(chosen.map(({ id }) => id))}
        />
      }
    >
      <Body followed={followed} again={again}>
        <Asks employers={employers} ticked={ticked} pages={pages} agent={agent}>
          <Choice
            employers={waits}
            ticked={new Set(chosen.map(({ id }) => id))}
            disabled={starting}
            onChange={(id, on) => setPicks(new Map([...picks, [id, on]]))}
          />
        </Asks>
      </Body>
      <Trouble trouble={trouble ?? (named && { kind: "agentChanged" })} />
    </Dialog>
  );
}
