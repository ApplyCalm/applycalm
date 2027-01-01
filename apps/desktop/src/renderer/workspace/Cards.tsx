import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import {
  Archive,
  ArchiveRestore,
  Check,
  ClipboardCheck,
  FilePen,
  FileText,
  Minus,
  Plus,
} from "lucide-react";
import { Fragment, useContext, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { whoseWord } from "../cv-file.ts";
import { BuildLink } from "../cv-build/BuildLink.tsx";
import { importFrom } from "../cv-import/import-route.ts";
import { count, isolated } from "../format.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { nameOfLanguage } from "../language-names.ts";
import type { NamedCvFile } from "../preview/cv-model.ts";
import { type FeedItem, type Local, wordsIn } from "../preview/model.ts";
import { directionOf } from "../../shared/settings.ts";
import { Button, CutText, Dot, FOCUS, Icon, PAGE_ICON } from "@applycalm/ui";
import { lineDirection } from "@applycalm/resume-engine/line-direction";
import { ChosenLanguage, LanguagePick } from "./ApplicationLanguage.tsx";
import { FormPicture } from "./FormPicture.tsx";
import { ReadyActions, readyTitle } from "./ReadyActions.tsx";
import { useCardActions } from "./card-actions.ts";
import { TwoModels } from "./TwoModels.tsx";

export const CARD = "rounded-card border border-line bg-raised p-4";
export const HEADING = "text-heading font-medium";
const SUBHEADING = "text-small font-medium text-ink-muted";

type Item<K extends FeedItem["kind"]> = Extract<FeedItem, { kind: K }>;
type FitItem = Omit<Item<"fit">, "at" | "kind">;

/**
 * A line the agent writes on the card. It is asked to write in the person's language, so a line all
 * in another one runs in its own direction from the card's start, as a CV's line does on the CV
 * card, and one that only names something in another script keeps the card's (Next 346).
 */
function AgentLine({ text }: { readonly text: string }) {
  const side = directionOf(useLanguage());
  // Chromium knows match-parent only by its -webkit- name.
  return (
    <p dir={lineDirection(text, side)} className="min-w-0 flex-1 [text-align:-webkit-match-parent]">
      {text}
    </p>
  );
}

function Points({ points, good }: { readonly points: readonly Local[]; readonly good: boolean }) {
  const language = useLanguage();
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {points.map((point, at) => (
        <li key={`${at} ${point.en}`} className="flex gap-2 text-body">
          <Icon
            icon={good ? Plus : Minus}
            className={`mt-1 ${good ? "text-success" : "text-attention"}`}
          />
          <AgentLine text={wordsIn(point, language)} />
        </li>
      ))}
    </ul>
  );
}

function Reasons({ reasons }: { readonly reasons: readonly Local[] }) {
  const language = useLanguage();
  return (
    <ul className="mt-1 flex flex-col gap-1">
      {reasons.map((reason, at) => (
        <li key={`${at} ${reason.en}`} className="flex gap-2 text-body">
          <Icon icon={Check} className="mt-1 text-ink-muted" />
          <AgentLine text={wordsIn(reason, language)} />
        </li>
      ))}
    </ul>
  );
}

/** What the person settles with "Tailor and fill": a CV, and the language to apply in. */
interface FitChoice {
  readonly cv: string;
  /** Absent on a card drawn in the preview, which offers no language. */
  readonly language?: string | undefined;
}

interface FitChoiceProps {
  readonly item: FitItem;
  readonly chosen: FitChoice;
  readonly choose: (choice: FitChoice) => void;
}

interface CvChoiceProps {
  readonly item: FitItem;
  readonly chosen: string;
  readonly choose: (cv: string) => void;
}

/** The person removed the CV the agent proposed, so they choose another, or add one first. */
function ProposedGone({ name, left }: { readonly name: string; readonly left: number }) {
  const { t } = useTranslation();
  const address = useContext(PageAddressContext);
  const there = useCardActions()?.there;
  const cv = isolated(name);
  if (left > 0) return <p className="mt-1 mb-2 text-body">{t("fit.proposedGone", { cv })}</p>;
  if (there !== undefined)
    return (
      <p className="mt-1 text-body">{t("other.fit.noneLeft", { cv, computer: there.computer })}</p>
    );
  return (
    <div className="mt-1 flex flex-col items-start gap-2">
      <p className="text-body">{t("fit.noneLeft", { cv })}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          icon={Plus}
          onClick={() => {
            location.hash = importFrom(address.current());
          }}
        >
          {t("cvs.add")}
        </Button>
        <BuildLink />
      </div>
    </div>
  );
}

/**
 * The person's CVs as one choice, the one the agent proposes chosen at first, and why it
 * proposes that one. "Tailor and fill" confirms the choice (PRD, Journey B step 4).
 */
function CvChoice({ item, chosen, choose }: CvChoiceProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const label = useId();
  const proposed = item.cvs.find((cv) => cv.id === item.cv);
  const offered = item.cvs.filter((cv) => cv.removed !== true);
  return (
    <>
      <h3 id={label} className={`mt-3 ${SUBHEADING}`}>
        {t("fit.cv")}
      </h3>
      {proposed?.removed === true ? (
        <ProposedGone name={proposed.name} left={offered.length} />
      ) : offered.some((cv) => cv.id === chosen) ? null : (
        <p className="mt-1 mb-2 text-body">{t("fit.pickedGone")}</p>
      )}
      <RadioGroup
        aria-labelledby={label}
        value={chosen}
        onValueChange={(value) => choose(value)}
        className="mt-1 flex flex-col gap-1"
      >
        {offered.map((cv) => (
          <Radio.Root
            key={cv.id}
            value={cv.id}
            className={`group flex items-center gap-3 rounded-control border border-line px-3 py-2 text-start data-checked:border-link data-checked:bg-lit ${FOCUS}`}
          >
            <span className="grid size-4 shrink-0 place-items-center rounded-full border border-line-strong group-data-checked:border-link">
              <Radio.Indicator className="size-2 rounded-full bg-link" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-baseline gap-3">
                <CutText text={cv.name} className="min-w-0 flex-1 text-body font-medium" />
                {cv.id === item.cv ? (
                  <span className="shrink-0 text-small text-ink-muted">{t("fit.proposed")}</span>
                ) : null}
              </span>
              <span className="flex min-w-0 items-center gap-2 text-small text-ink-muted">
                <span className="shrink-0">{nameOfLanguage(cv.language, language)}</span>
                <Dot />
                <CutText text={cv.headline} className="min-w-0" />
              </span>
            </span>
          </Radio.Root>
        ))}
      </RadioGroup>
      {proposed === undefined || proposed.removed === true ? null : (
        <>
          <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.why", { cv: proposed.name })}</h3>
          <Reasons reasons={item.reasons} />
        </>
      )}
    </>
  );
}

/** The CV the person chose for the job, once the card is settled. */
function ChosenCv({ item }: { readonly item: FitItem }) {
  const { t } = useTranslation();
  const chosen = item.cvs.find((cv) => cv.id === item.cv);
  if (chosen === undefined) return null;
  return (
    <p className="mt-3 flex items-center gap-2 text-body">
      <Icon icon={FileText} className={PAGE_ICON.pink} />
      <span className="text-small text-ink-muted">{t("fit.cv")}</span>
      <bdi data-cv="" className="font-medium">
        {chosen.name}
      </bdi>
    </p>
  );
}

/**
 * What the person chose on the card: Tailor and fill, Tailor with two models, or Skip, which
 * archived the application.
 */
function FitAnswer({ item }: { readonly item: FitItem }) {
  const { t } = useTranslation();
  const skipped = item.skipped === true;
  const ahead = { adjust: t("fit.chosenAhead"), asIs: t("fit.chosenAsIs") };
  const pressed = item.two ? t("fit.chosenTwo") : t("fit.chosen");
  const chosen = item.ahead === undefined ? pressed : ahead[item.ahead];
  return (
    <p className="mt-4 flex items-center gap-2 text-small text-ink-muted">
      <Icon icon={skipped ? Archive : Check} className={skipped ? "" : "text-success"} />
      {skipped ? t("fit.skipped") : chosen}
    </p>
  );
}

/** Why the card asks though the person chose a CV in Find jobs. */
function AsksAgain({ again }: { readonly again: NonNullable<FitItem["again"]> }) {
  const { t } = useTranslation();
  const words = {
    gone: t("fit.againGone"),
    changed: t("fit.againChanged"),
    gap: t("fit.againGap", { gap: again.why === "gap" ? isolated(again.gap) : "" }),
  };
  return <p className="mt-2 text-small text-ink-muted">{words[again.why]}</p>;
}

/** The card waits again, as the person moved the application they skipped back into work. */
function FitReopened() {
  const { t } = useTranslation();
  return (
    <p className="mt-4 flex items-baseline gap-2 text-small text-ink-muted">
      <Icon icon={ArchiveRestore} className="mt-0.5 shrink-0 self-start" />
      <span>{t("fit.reopened")}</span>
    </p>
  );
}

/**
 * The card's choices while it waits, the CV and the language to apply in, what the person chose
 * once it is settled, or none after Skip or closing.
 */
function FitChoices({ item, chosen, choose }: FitChoiceProps) {
  const known = useMemo(() => item.cvs.map((cv) => cv.language), [item.cvs]);
  if (item.skipped === true) return null;
  if (item.chosen)
    return (
      <>
        <ChosenCv item={item} />
        {item.language === undefined ? null : <ChosenLanguage code={item.language} />}
      </>
    );
  if (item.closed === true) return null;
  return (
    <>
      <CvChoice item={item} chosen={chosen.cv} choose={(cv) => choose({ ...chosen, cv })} />
      {item.language === undefined || chosen.language === undefined ? null : (
        <LanguagePick
          heading={SUBHEADING}
          posting={item.language}
          known={known}
          chosen={chosen.language}
          choose={(language) => choose({ ...chosen, language })}
        />
      )}
    </>
  );
}

/** Tailor and fill, with the CV and the language the person kept, and Skip. */
function FitButtons({ item, chosen }: Omit<FitChoiceProps, "choose">) {
  const { t } = useTranslation();
  const actions = useCardActions();
  const { cv, language } = chosen;
  const offered = item.cvs.find((other) => other.id === cv && other.removed !== true);
  const tailor =
    actions === undefined || language === undefined
      ? undefined
      : () => actions.chooseCv(cv, language);
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button kind="main" icon={FilePen} onClick={tailor} disabled={offered === undefined}>
        {t("fit.tailor")}
      </Button>
      <Button onClick={actions?.skip}>{t("fit.skip")}</Button>
      <TwoModels cv={offered} language={language} />
    </div>
  );
}

interface FitCardProps {
  readonly item: FitItem;
  /** What the person picked, where the page keeps it. Without one it is the card's own. */
  readonly picked?: Pick<FitChoiceProps, "chosen" | "choose">;
}

/**
 * The CV for the job, what matches and what is missing, and the choice to prepare the
 * application or skip it.
 */
export function FitCard({ item, picked }: FitCardProps) {
  const { t } = useTranslation();
  const skipped = item.skipped === true;
  const [own, setOwn] = useState<FitChoice>({ cv: item.cv, language: item.language });
  const { chosen, choose } = picked ?? { chosen: own, choose: setOwn };
  return (
    <article className={CARD}>
      <h2 data-card="fit" tabIndex={-1} className={`rounded-control ${HEADING} ${FOCUS}`}>
        {t("fit.title")}
      </h2>
      {item.again === undefined || item.chosen || skipped ? null : <AsksAgain again={item.again} />}
      <FitChoices item={item} chosen={chosen} choose={choose} />
      <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.strengths")}</h3>
      <Points points={item.strengths} good />
      {item.gaps.length === 0 ? null : (
        <>
          <h3 className={`mt-3 ${SUBHEADING}`}>{t("fit.gaps")}</h3>
          <Points points={item.gaps} good={false} />
        </>
      )}
      {item.reopened === true ? <FitReopened /> : null}
      {item.chosen || skipped ? (
        <FitAnswer item={item} />
      ) : item.closed === true ? null : (
        <FitButtons item={item} chosen={chosen} />
      )}
    </article>
  );
}

/** The CV the form holds, whole at any width, as the person reads here which file it is. */
function AttachedCv({ name, whose }: NamedCvFile) {
  const { t } = useTranslation();
  return (
    <div className="mt-3 text-small">
      <p className="text-ink-muted">{t("ready.attached")}</p>
      <p className="wrap-anywhere">
        {t("sentFile.named", { whose: whoseWord(t, whose), file: isolated(name) })}
      </p>
    </div>
  );
}

/** The second moment: the filled form waits for the person, with a folded corner from the logo. */
export function ReadyCard({ item }: { readonly item: Item<"ready"> }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const facts = [
    { key: "filled", name: t("ready.filled"), value: count(item.filled, locale) },
    { key: "profile", name: t("ready.fromProfile"), value: count(item.fromProfile, locale) },
    { key: "saved", name: t("ready.fromSaved"), value: count(item.fromSaved, locale) },
    { key: "answered", name: t("ready.answered"), value: count(item.answered, locale) },
  ];
  return (
    <article className={`relative ${CARD}`}>
      <span aria-hidden="true" className="fold" />
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <h2 className={`flex items-center gap-2 ${HEADING}`}>
            <Icon
              icon={ClipboardCheck}
              className={(item.sent ?? item.gone) ? "text-ink-muted" : "text-ready"}
            />
            {readyTitle(t, item)}
          </h2>
          <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-small">
            {facts.map((fact) => (
              <Fragment key={fact.key}>
                <dt className="text-ink-muted">{fact.name}</dt>
                {/* Digits run left to right in Arabic too, so units stand under units. */}
                <dd dir="ltr" className="text-end tabular-nums">
                  {fact.value}
                </dd>
              </Fragment>
            ))}
          </dl>
        </div>
        <FormPicture at={item.picture} />
      </div>
      {item.file === undefined ? null : <AttachedCv {...item.file} />}
      <ReadyActions item={item} />
    </article>
  );
}
