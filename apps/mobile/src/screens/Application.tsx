import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import AppWindow from "lucide-react-native/icons/app-window";
import Archive from "lucide-react-native/icons/archive";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Monitor from "lucide-react-native/icons/monitor";
import Square from "lucide-react-native/icons/square";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../app.tsx";
import { offeredIn } from "../jobs/cv-review.ts";
import type { Connection } from "../link/phone-link.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Initial } from "../parts/Initial.tsx";
import { type Mark, Marked } from "../parts/Marked.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useJob, useJobTabs, useLink } from "../use.ts";
import type { CardOf } from "./application/card.ts";
import { CvCard } from "./application/CvCard.tsx";
import { FitCard } from "./application/FitCard.tsx";
import { History } from "./application/History.tsx";
import { InLineCard } from "./application/InLineCard.tsx";
import { MarkApplied } from "./application/MarkApplied.tsx";
import { QuestionCard } from "./application/QuestionCard.tsx";
import { SiteCard } from "./application/SiteCard.tsx";
import { StoppedCard } from "./application/StoppedCard.tsx";
import { ToldBanner } from "./application/Told.tsx";
import {
  type HasPage,
  inPage,
  looksOnly,
  mainInPage,
  marksApplied,
  maySent,
  onComputerOnly,
  quiet,
  stopped,
  waitsNow,
  workOf,
} from "./application/waits.ts";
import type { Need } from "./need-lines.ts";
import { needMark, needWords } from "./need-words.ts";
import { NextNeed } from "./NextNeed.tsx";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

type JobNow = ReturnType<typeof useJob>;

/** What waits, as the list says it, and how many questions or changes there are when a second one
 * lies below the first. */
function headWords(
  t: TFunction,
  { questions, site, cvChanges }: PhoneJob,
  waits: Need["kind"],
): string {
  if (waits === "question" && questions.length > 1)
    return t("job.questions", { number: questions.length });
  const changes = cvChanges === null ? 0 : offeredIn(cvChanges).length;
  if (waits === "cvChanges" && changes > 1) return t("job.cv.review", { number: changes });
  const other = waits === "site" && (site?.board === true || site?.framed === true);
  return needWords(t, other ? "otherSite" : waits);
}

/** The role, the company and what the application waits for. */
function Head({ job }: { readonly job: PhoneJob }) {
  const { t } = useTranslation();
  const { company, role } = job;
  const waits = waitsNow(job);
  const beside = useBeside();
  return (
    <View style={{ gap: SPACE.m }}>
      <View style={{ flexDirection: beside, gap: SPACE.m }}>
        <Initial company={company} />
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <Words size="title" weight="medium" heading>
            {role ?? company ?? t("needs.newApplication")}
          </Words>
          {role === null || company === null ? null : <Words tone="inkMuted">{company}</Words>}
        </View>
      </View>
      {waits === null ? null : (
        <Marked {...needMark(waits)} size="body" text={headWords(t, job, waits)} />
      )}
    </View>
  );
}

function pageWords(t: TFunction, here: NonNullable<ReturnType<typeof inPage>>): string {
  if (here === "held") return t("job.heldHere");
  if (here === "pack") return t("job.packReady");
  return here === "ready" ? t("job.readyHere") : t("job.formHere");
}

function workWords(t: TFunction, work: ReturnType<typeof workOf>): string {
  if (work === "revising") return t("cv.revising");
  return work === "starting" ? t("job.starting") : t("announce.working");
}

/** The agent at work, or that it waits for the computer, and Stop once there is a turn to stop. */
function Working({ job, open, off, hasPage }: CardOf & Pick<CardsProps, "hasPage">) {
  const { application, turn } = job;
  const { t } = useTranslation();
  const beside = useBeside();
  const work = workOf(job, hasPage);
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        {work === "onComputer" ? (
          <Marked icon={Monitor} tone="inkMuted" size="body" text={t("job.onComputer")} />
        ) : (
          <View style={{ flexDirection: beside, gap: SPACE.m }}>
            <Spinner />
            <Words fills={beside === "row"}>{workWords(t, work)}</Words>
          </View>
        )}
        {turn === null ? null : (
          <Button
            icon={Square}
            full
            label={t("composer.stop")}
            disabled={off}
            onPress={() =>
              void open.press({ name: "stopJob", input: { application, turnId: turn } })
            }
          />
        )}
      </View>
    </Card>
  );
}

const atComputer: Mark = { icon: Monitor, tone: "inkMuted" };
const onPage: Mark = { icon: AppWindow, tone: "inkMuted" };
const sent: Mark = { icon: CircleAlert, tone: "attention" };

interface OpenPageProps {
  readonly main?: boolean;
  readonly onOpen: () => void;
}

function OpenPage({ main = false, onOpen }: OpenPageProps) {
  const { t } = useTranslation();
  return (
    <Button
      kind={main ? "main" : "plain"}
      icon={AppWindow}
      label={t("live.open")}
      onPress={onOpen}
    />
  );
}

/** Where the person goes on, for what has no card here, with the button that takes them there. */
function GoOn({
  mark = atComputer,
  text,
  children,
}: {
  readonly mark?: Mark;
  readonly text: string;
  readonly children?: ReactNode;
}) {
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...mark} size="body" text={text} />
        {children}
      </View>
    </Card>
  );
}

type FormProps = CardOf & Pick<CardsProps, "hasPage" | "onOpen">;

/** The form the person sent, whose site did not say that it arrived. */
function MaybeSent({ site, hasPage, onOpen, ...props }: FormProps & { readonly site: string }) {
  const { job } = props;
  const { t } = useTranslation();
  const alone = maySent(job, hasPage) === "alone";
  return (
    <>
      <GoOn mark={sent} text={t("feed.maybeSent", { site })}>
        {alone && inPage(job, hasPage) !== undefined ? <OpenPage onOpen={onOpen} /> : null}
        <MarkApplied {...props} />
      </GoOn>
      {alone && looksOnly(job, hasPage) ? <OpenPage onOpen={onOpen} /> : null}
    </>
  );
}

/** What waits for the form in the page: the person goes on there, or at the computer. */
function FormCard({ hasPage, onOpen, ...props }: FormProps) {
  const { job } = props;
  const { t } = useTranslation();
  const here = inPage(job, hasPage);
  const ready = job.waits === "ready";
  const marks = ready && job.maybeSent === undefined && marksApplied(job, hasPage);
  const applied = marks ? <MarkApplied {...props} /> : null;
  if (here !== undefined)
    return (
      <GoOn mark={onPage} text={pageWords(t, here)}>
        <OpenPage main={mainInPage(job)} onOpen={onOpen} />
        {applied}
      </GoOn>
    );
  const atPack = ready && job.pack === true ? t("job.packReady") : undefined;
  if (looksOnly(job, hasPage))
    return (
      <>
        <GoOn text={atPack ?? (ready ? t("job.readyLook") : t("job.onComputerLook"))}>
          {applied}
        </GoOn>
        <OpenPage onOpen={onOpen} />
      </>
    );
  if (ready) return <GoOn text={atPack ?? t("job.ready")}>{applied}</GoOn>;
  const atWork = job.busy && job.inLine !== true;
  if (!onComputerOnly(job, hasPage) || (atWork && workOf(job, hasPage) === "onComputer"))
    return null;
  return <GoOn text={t("job.onComputer")} />;
}

/** What the screen says once nothing of the application waits and no agent works on it. */
function Quiet({ skipped }: { readonly skipped: boolean }) {
  const { t } = useTranslation();
  return skipped ? (
    <Notice
      icon={Archive}
      tone="inkMuted"
      title={t("job.skip.done")}
      help={t("job.skip.doneHelp")}
    />
  ) : (
    <Notice icon={CircleCheck} tone="success" title={t("job.quiet")} help={t("job.quietHelp")} />
  );
}

interface CardsProps extends CardOf, Pick<JobNow, "picked" | "review" | "told"> {
  /** Whether the application has a page open, which the person can go on with here. */
  readonly hasPage: HasPage;
  readonly onOpen: () => void;
}

/** A card for each thing the phone can answer, and a line for what only the computer answers. */
function Cards({ picked, review, told, hasPage, onOpen, ...props }: CardsProps) {
  const { job } = props;
  const atWork = job.busy && job.inLine !== true;
  const [may, site] = [maySent(job, hasPage), job.maybeSent?.site];
  return (
    <>
      {job.questions.map((asked) => (
        <QuestionCard key={asked.number} {...props} asked={asked} />
      ))}
      {job.site === null ? null : <SiteCard key={job.site.asked} {...props} site={job.site} />}
      {stopped(job) ? <StoppedCard {...props} /> : null}
      {job.inLine === true ? <InLineCard {...props} /> : null}
      {atWork ? <Working {...props} hasPage={hasPage} /> : null}
      {job.fit === null ? null : <FitCard {...props} {...{ picked }} fit={job.fit} />}
      {job.cvChanges === null ? null : (
        <CvCard {...props} {...{ review }} changes={job.cvChanges} />
      )}
      {may === undefined || site === undefined ? null : (
        <MaybeSent {...props} {...{ site, hasPage, onOpen }} />
      )}
      {may === "alone" ? null : <FormCard {...props} {...{ hasPage, onOpen }} />}
      {quiet(job) ? <Quiet skipped={told === "skipped"} /> : null}
    </>
  );
}

function Opening() {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t("job.loading")}>
      <Spinner />
    </View>
  );
}

function Missing() {
  const { t } = useTranslation();
  return (
    <Notice
      icon={CircleAlert}
      tone="attention"
      title={t("job.missing")}
      help={t("job.missingHelp")}
    />
  );
}

/** What stays over the application: that it is old, what became of a press, or that one is sent. */
function Pinned({ now, connection }: { readonly now: JobNow; readonly connection: Connection }) {
  const { t } = useTranslation();
  const closed = useHeld(connection !== "open", QUIET_MS);
  const slow = useHeld(now.sending !== undefined && connection === "open", QUIET_MS);
  const away = connection === "away";
  // A press the lost connection took with it tells of both, so one banner says so.
  if (closed && now.told === "lost")
    return away ? <OldBanner away text={t("job.told.lost")} /> : <ToldBanner told="lost" />;
  return (
    <>
      {closed ? <OldBanner away={away} text={t("job.old")} /> : null}
      {slow ? <Banner text={t("job.sending")} /> : null}
      {now.told === undefined || now.told === "skipped" ? null : (
        <ToldBanner told={now.told} onClose={now.told === "lost" ? undefined : now.open.heard} />
      )}
    </>
  );
}

type Props = NativeStackScreenProps<Screens, "application">;

function Opened({ route, navigation }: Props) {
  const view = useLink();
  const tabs = useJobTabs(route.params.application)?.tabs;
  const hasPage = tabs === undefined ? "unknown" : tabs.length > 0;
  const now = useJob(route.params.application);
  const connection = view.state === "paired" ? view.connection : "away";
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  const { job, open, old, missing, sending, picked, review, told } = now;
  if (job === undefined)
    return <Page>{missing ? <Missing /> : connection === "away" ? <Away /> : <Opening />}</Page>;
  const opens = () => navigation.navigate("live", route.params);
  // Back leads to the list, and not through every application before it.
  const onNext = (application: string) => navigation.replace("application", { application });
  // A card that is about the page has the button itself.
  const inCard = inPage(job, hasPage) !== undefined || looksOnly(job, hasPage);
  return (
    <Page pinned={<Pinned {...{ now, connection }} />}>
      <Head job={job} />
      {hasPage !== true || inCard ? null : <OpenPage onOpen={opens} />}
      <Cards
        {...{ job, open, picked, review, told, hasPage }}
        onOpen={opens}
        off={old || sending !== undefined}
        sending={sending !== undefined}
      />
      <NextNeed after={job} onOpen={onNext} />
      {job.history === undefined ? null : <History past={job.history} />}
    </Page>
  );
}

/** One application: what waits for the person in it, their answer, and what happened before. */
export function Application(props: Props) {
  // The live page of one leads on to the next in this same screen, which starts anew for it.
  return <Opened key={props.route.params.application} {...props} />;
}
