// Your turn with nothing left: what the agent does now, and where to go from here.
import { Button, Icon } from "@applycalm/ui";
import { AppWindow, Briefcase, CircleCheck, Play, SearchCheck } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Settings } from "../../shared/settings.ts";
import { atWorkNow } from "../applications/live-record.ts";
import { FIND_ROUTE } from "../find/find-route.ts";
import { count } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { useLineWords } from "../frame/line-words.ts";
import { LineRests } from "../frame/LineRests.tsx";
import { RoomHolders } from "../frame/RoomHolders.tsx";
import { GoalLine } from "../goal/GoalLine.tsx";
import { useLocale } from "../i18n.ts";
import { CARD } from "../workspace/Cards.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { noRoomIn } from "./goes-on.ts";

/** The application at work, by its name, with the way to watch it. */
function Works({ id }: { readonly id: string }) {
  const { t } = useTranslation();
  const { workingOn, unread } = useFrameData();
  const job = workingOn.find((one) => one.id === id);
  if (job === undefined) return null;
  return (
    <div data-part="works" className={`${CARD} flex flex-wrap items-center gap-x-4 gap-y-2`}>
      <div className="flex min-w-40 flex-1 flex-col gap-0.5 wrap-anywhere">
        <p className="text-small text-ink-muted">{t("turn.empty.works")}</p>
        <p className="text-body font-medium">
          <bdi>{unread?.get(id) ?? job.role}</bdi>
        </p>
        {job.company === "" ? null : (
          <p className="text-small text-ink-muted">
            <bdi>{job.company}</bdi>
          </p>
        )}
      </div>
      <PageLink icon={AppWindow} to={`workspace/${id}`} words={t("turn.openApplication")} />
    </div>
  );
}

/**
 * Those in the line. After a restart they stand still until the person's Continue, at a usage limit
 * until its reset, and without room for one more page until the person closes one of those named.
 */
function InLine() {
  const { t } = useTranslation();
  const locale = useLocale();
  const { line } = useFrameData();
  const { noRoom } = useLineWords();
  const many = line?.entries.length ?? 0;
  if (many === 0) return null;
  const held = line?.entries.some(({ why }) => why === "restart") === true;
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-body">{t("turn.empty.line", { count: many, n: count(many, locale) })}</p>
      {held ? (
        <>
          <p className="text-small text-pretty text-ink-muted">{t("line.afterRestart")}</p>
          <Button size="small" icon={Play} onClick={() => void window.applycalm.goOnWithLine()}>
            {t("line.goOn")}
          </Button>
        </>
      ) : null}
      <LineRests />
      {noRoomIn(line) ? (
        <div>
          <p className="text-small text-pretty text-ink-muted">{noRoom}</p>
          <RoomHolders className="mt-1" />
        </div>
      ) : null}
    </div>
  );
}

interface NothingWaitsProps {
  readonly heading: (words: string) => ReactNode;
  readonly settings: Settings;
}

export function NothingWaits({ heading, settings }: NothingWaitsProps) {
  const { t } = useTranslation();
  const { line, workingOn } = useFrameData();
  const at = atWorkNow(line, workingOn);
  const idle = at === undefined && (line?.entries.length ?? 0) === 0;
  return (
    <div data-part="nothing-waits" data-kept="" className="flex flex-col gap-4">
      <div className="flex items-start gap-2">
        <Icon icon={CircleCheck} className="mt-1 text-success" />
        {heading(t("turn.empty.title"))}
      </div>
      {at === undefined ? null : <Works id={at} />}
      <InLine />
      {idle ? <p className="text-body text-pretty text-ink-muted">{t("turn.empty.idle")}</p> : null}
      <GoalLine settings={settings} />
      <div className="flex flex-wrap gap-2">
        <PageLink
          icon={SearchCheck}
          kind="main"
          size="usual"
          to={FIND_ROUTE}
          words={t("turn.empty.find")}
        />
        <PageLink
          icon={Briefcase}
          size="usual"
          to="applications"
          words={t("turn.empty.applications")}
        />
      </div>
    </div>
  );
}
