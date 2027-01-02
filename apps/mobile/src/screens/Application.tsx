import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import AppWindow from "lucide-react-native/icons/app-window";
import Archive from "lucide-react-native/icons/archive";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Monitor from "lucide-react-native/icons/monitor";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../screens.ts";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import { Banner } from "../parts/Banner.tsx";
import { link } from "../phone.ts";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { type Mark, Marked } from "../parts/Marked.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useJob, useJobTabs, useLink } from "../use.ts";
import { AppliedNotice } from "./application/AppliedNotice.tsx";
import type { CardOf } from "./application/card.ts";
import { CvCard } from "./application/CvCard.tsx";
import { FitCard } from "./application/FitCard.tsx";
import { Head } from "./application/Head.tsx";
import { History } from "./application/History.tsx";
import { InLineCard } from "./application/InLineCard.tsx";
import { MarkApplied } from "./application/MarkApplied.tsx";
import { OpenPage } from "./application/OpenPage.tsx";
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
  appliedNow,
  quiet,
  stopped,
  workOf,
} from "@applycalm/core/phone-side/waits";
import { needMark, needWords } from "./need-words.ts";
import { NextNeed } from "./NextNeed.tsx";
import { toApplication } from "./to-application.ts";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

type JobNow = ReturnType<typeof useJob>;

function pageWords(t: TFunction, here: "pack" | "form" | "held"): string {
  if (here === "held") return t("job.heldHere");
  return here === "pack" ? t("job.packReady") : t("job.formHere");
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
            <Spinner before="body" />
            <Words fills={beside === "row"} weight="strong" tone="progress">
              {workWords(t, work)}
            </Words>
          </View>
        )}
        {turn === null ? null : (
          <Button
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
        {children === undefined ? null : <View style={{ gap: SPACE.m }}>{children}</View>}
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
        {alone && inPage(job, hasPage) !== undefined ? (
          <Button label={t("live.open")} onPress={onOpen} />
        ) : null}
        <MarkApplied {...props} />
      </GoOn>
      {alone && looksOnly(job, hasPage) ? (
        <OpenPage application={job.application} onOpen={onOpen} />
      ) : null}
    </>
  );
}

interface ReadyProps extends Pick<CardsProps, "job" | "onOpen"> {
  readonly children: ReactNode;
}

/** A form that is filled in and waits for Submit in the page, as its card in the list says it. */
function ReadyInPage({ job, onOpen, children }: ReadyProps) {
  const { t } = useTranslation();
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <View style={{ gap: SPACE.s }}>
          <Marked {...needMark("ready")} text={needWords(t, "ready")} state />
          <Words tone="inkMuted">{t("needs.readyHelp")}</Words>
        </View>
        <View style={{ gap: SPACE.s }}>
          <Button
            kind={mainInPage(job) ? "main" : "plain"}
            label={t("needs.review")}
            onPress={onOpen}
          />
          {children}
        </View>
      </View>
    </Card>
  );
}

/** What waits for the form in the page: the person goes on there, or at the computer. */
function FormCard({ hasPage, onOpen, ...props }: FormProps) {
  const { job } = props;
  const { t } = useTranslation();
  const here = inPage(job, hasPage);
  const ready = job.waits === "ready";
  const marks = ready && job.maybeSent === undefined && marksApplied(job, hasPage);
  const applied = marks ? <MarkApplied {...props} /> : undefined;
  if (here === "ready") return <ReadyInPage {...{ job, onOpen }}>{applied}</ReadyInPage>;
  if (here !== undefined)
    return (
      <GoOn mark={here === "pack" ? needMark("packMade") : onPage} text={pageWords(t, here)}>
        <Button kind={mainInPage(job) ? "main" : "plain"} label={t("live.open")} onPress={onOpen} />
        {applied}
      </GoOn>
    );
  if (ready && job.made === "email")
    return (
      <GoOn mark={needMark("emailMade")} text={t("job.emailReady")}>
        {applied}
      </GoOn>
    );
  const pack = ready && job.made === "pack";
  const [mark, atPack] = pack ? [needMark("packMade"), t("job.packReady")] : [atComputer];
  if (looksOnly(job, hasPage))
    return (
      <>
        <GoOn mark={mark} text={atPack ?? (ready ? t("job.readyLook") : t("job.onComputerLook"))}>
          {applied}
        </GoOn>
        <OpenPage application={job.application} onOpen={onOpen} />
      </>
    );
  if (ready)
    return (
      <GoOn mark={mark} text={atPack ?? t("job.ready")}>
        {applied}
      </GoOn>
    );
  const atWork = job.busy && job.inLine !== true;
  if (!onComputerOnly(job, hasPage) || (atWork && workOf(job, hasPage) === "onComputer"))
    return null;
  return <GoOn text={t("job.onComputer")} />;
}

/** What the screen says once nothing of the application waits and no agent works on it. */
function Quiet({ skipped, applied }: { readonly skipped: boolean; readonly applied: boolean }) {
  const { t } = useTranslation();
  // The computer may have it as applied since the person skipped it here.
  if (applied) return <AppliedNotice />;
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
  const isApplied = appliedNow(job);
  return (
    <>
      {job.questions.map((asked) => (
        <QuestionCard key={asked.number} {...props} asked={asked} />
      ))}
      {job.site === null ? null : (
        <SiteCard key={job.site.asked} {...props} {...{ onOpen }} site={job.site} />
      )}
      {stopped(job) && !isApplied ? <StoppedCard {...props} /> : null}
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
      {quiet(job) || isApplied ? <Quiet skipped={told === "skipped"} applied={isApplied} /> : null}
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
  // The answer to a press can come once another application lies over this one.
  const opens = () => {
    if (navigation.isFocused()) navigation.navigate("live", route.params);
  };
  // Back leads to the list, and not through every application before it.
  const onNext = (application: string) =>
    navigation.dispatch(toApplication(application, route.params.application));
  // A card that is about a page has the button itself, and that of a site opens another page.
  const opensSite = job.site !== null && link.carries("openAskedSite");
  const inCard = opensSite || inPage(job, hasPage) !== undefined || looksOnly(job, hasPage);
  return (
    <Page pinned={<Pinned {...{ now, connection }} />}>
      <Head job={job} />
      <Cards
        {...{ job, open, picked, review, told, hasPage }}
        onOpen={opens}
        off={old || sending !== undefined}
        sending={sending !== undefined}
      />
      {hasPage !== true || inCard ? null : (
        <OpenPage application={job.application} onOpen={opens} />
      )}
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
