import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { FileSearch } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FIELD, fieldsOf } from "../../shared/import-fields.ts";
import type { ImportReview } from "../../shared/import-review.ts";
import { cliOf } from "../../shared/settings.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import type { Fields } from "@applycalm/core/profile-forms";
import type { SettingsState } from "../use-settings.ts";
import { Button, PageHeader } from "@applycalm/ui";
import { CameLate } from "./CameLate.tsx";
import { ChooseFiles } from "./ChooseFiles.tsx";
import { givenIn, useGivenNote, useGivenRefusal } from "./given-words.ts";
import { ImportAgent, useImportPick } from "./ImportAgent.tsx";
import type { EntryEditing } from "./FoundRow.tsx";
import { type ProblemsByField, readSave } from "./live.ts";
import { notKept, tooLongNow } from "./too-long.ts";
import { ReadingFiles } from "./ReadingFiles.tsx";
import { ReviewFound } from "./ReviewFound.tsx";
import {
  AgentChanged,
  NothingFound,
  NotRead,
  ProviderQuestion,
  RunRefused,
  SaveFailed,
  StepFailed,
  Stopped,
} from "./RunNotice.tsx";
import { TrainingNote } from "../workspace/TrainingNote.tsx";
import { BEFORE_RUN, type ImportActions, type ImportView } from "./view.ts";

export interface ImportPageProps {
  readonly route: string;
  /** Undefined until the main process gave the import, when the page shows its header only. */
  readonly view: ImportView | undefined;
  /** The files that came too late for this import, by name. */
  readonly late?: readonly string[] | undefined;
  /** What the buttons do, or undefined on a preview page, whose buttons do nothing. */
  readonly actions?: ImportActions;
  /** The entry open for editing as the page starts, for the preview's picture of one. */
  readonly opened?: string | undefined;
  readonly state: SettingsState;
  /** Another page the import is a part of, as the set-up's. Left out, it has the CVs' own page. */
  readonly around?: ((parts: ImportParts) => ReactNode) | undefined;
}

export interface ImportParts {
  /** The step's main action, or null when the step has it in its body or has none. */
  readonly action: ReactNode;
  readonly body: ReactNode;
}

interface Edits {
  readonly id: number;
  readonly values: Readonly<Record<string, string>>;
}

// One object for its life, so the page moves to a field at a press of Save alone.
const NO_PROBLEMS: ProblemsByField = {};

type ReviewView = Extract<ImportView, { step: "review" }>;

/**
 * The review's fields as the person left them, each starting as the agent found it. The main
 * process hears each change, and what the person types here wins over what it tells back.
 */
function useReviewFields(view: ReviewView | undefined, actions: ImportActions | undefined) {
  const [edits, setEdits] = useState<Edits | undefined>(undefined);
  // Another review can have a field of the same name, which its own Save has not checked.
  const [found, setFound] = useState<{ readonly id: number; readonly problems: ProblemsByField }>();
  const problems = found?.id === view?.id ? (found?.problems ?? NO_PROBLEMS) : NO_PROBLEMS;
  const setProblems = (next: ProblemsByField) => {
    if (view !== undefined) setFound({ id: view.id, problems: next });
  };
  const here = edits?.id === view?.id ? edits?.values : undefined;
  const values = view === undefined ? {} : fieldsOf(view.review, { ...view.values, ...here });
  const fields: Fields = (name) => values[name] ?? "";
  const change = (name: string, value: string) => {
    if (view === undefined) return;
    const { id } = view;
    setEdits((before) => ({
      id,
      values: { ...(before?.id === id ? before.values : {}), [name]: value },
    }));
    // One that is too long says so at its field, and what was kept before it stays.
    if (Object.keys(notKept({ [name]: value })).length === 0) actions?.change(name, value);
  };
  const shown = {
    ...problems,
    ...(view === undefined ? {} : tooLongNow(view.review, fields, here ?? {})),
  };
  return { fields, change, problems, shown, setProblems };
}

type ReviewState = ReturnType<typeof useReviewFields>;

interface StepProps extends Pick<ImportPageProps, "state"> {
  readonly pick: ReturnType<typeof useImportPick>;
  readonly cli?: CliProvider | undefined;
  readonly piModel?: string | undefined;
  readonly openCodeModel?: string | undefined;
  readonly view: ImportView;
  readonly actions: ImportActions | undefined;
  readonly editing: EntryEditing;
  readonly fields: ReviewState;
}

interface ReviewProps extends Pick<StepProps, "actions" | "editing" | "fields"> {
  readonly view: ReviewView;
}

/** What Save cannot take as it stands: a field, or the choices of an end that has none yet. */
const UNREADY = '[aria-invalid="true"], [data-part=end-asked]:has([role=alert]) [role=radio]';

/** The review. Save goes to the first field it cannot take, and nothing changes while it saves. */
function Review({ view, actions, editing, fields }: ReviewProps) {
  const { problems } = fields;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (problems === NO_PROBLEMS) return;
    const field = box.current?.querySelector<HTMLElement>(UNREADY);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  }, [problems]);
  return (
    <div ref={box} inert={view.saving === true} className="flex flex-col gap-6">
      {view.saveFailed && !view.saving ? <SaveFailed given={view.given !== undefined} /> : null}
      <ReviewFound
        review={view.review}
        leftOut={view.leftOut}
        given={view.given}
        startOver={actions?.startOver}
        saving={view.saving === true}
        editing={editing}
        fields={fields.fields}
        change={fields.change}
        problems={fields.shown}
      />
    </div>
  );
}

function StepBody(props: StepProps) {
  const { t } = useTranslation();
  const note = useGivenNote(props.state.settings);
  const given = givenIn(props.view) !== undefined;
  const { view, actions, editing, fields, openCodeModel, piModel, cli, state, pick } = props;
  if (view.step === "choose")
    return <ChooseFiles actions={actions} opening={view.opening === true} />;
  if (view.step === "review")
    return <Review key={view.id} view={view} {...{ actions, editing, fields }} />;
  if (view.step === "reading")
    return (
      <ReadingFiles
        files={view.files}
        actions={actions}
        since={view.since}
        stopping={view.stopping === true}
      />
    );
  if (view.step === "unread") return <NotRead again={actions?.readAgain} />;
  if (view.step === "failed" && view.files.length === 0)
    return <FailedEarly {...{ view, actions, pick }} />;
  // The notes on Read my CVs and OpenAI say nothing of the service the question is about.
  const asking = view.step === "provider";
  // The note stands above the files, so a long list cannot push it out of sight.
  return (
    <div className="flex flex-col gap-6">
      {view.step === "ready" ? (
        view.stopped ? (
          <Stopped words={given ? t("import.given.stopped") : undefined} />
        ) : null
      ) : (
        <RunNotice view={view} actions={actions} pick={pick} />
      )}
      {actions === undefined ? null : (
        <ImportAgent
          state={state}
          onPick={pick.onPick}
          {...(given ? { name: t("cvBuild.agent"), applies: t("cvBuild.agentApplies") } : {})}
        />
      )}
      {piModel || openCodeModel || cli || asking ? null : (
        <TrainingNote
          open={actions === undefined ? undefined : () => window.applycalm.openDataControls()}
        />
      )}
      <ReadingFiles
        files={view.files}
        ready
        asking={asking}
        opening={isOpening(view)}
        actions={actions}
        cli={cli}
        piModel={piModel}
        openCodeModel={openCodeModel}
        note={given && !asking ? note : undefined}
      />
    </div>
  );
}

type NoticeProps = Pick<StepProps, "view" | "actions" | "pick">;

/** A step that failed before there was any file, where the person chooses as at the start. */
const FailedEarly = (props: NoticeProps) => (
  <div className="flex flex-col gap-6">
    <RunNotice {...props} />
    <ChooseFiles actions={props.actions} opening={false} />
  </div>
);

function RunNotice({ view, actions, pick }: NoticeProps) {
  const { t } = useTranslation();
  const refusal = useGivenRefusal();
  const given = givenIn(view) !== undefined;
  const name = given ? refusal.again : undefined;
  const off = pick.saving;
  if (view.step === "provider")
    return (
      <ProviderQuestion
        title={given ? t("import.given.providerTitle") : t("import.providerTitle")}
        provider={view.provider}
        eachTime={view.eachTime}
        confirm={actions?.confirmProvider}
        off={off}
      />
    );
  const again = canFind(view) ? () => actions?.find() : undefined;
  if (view.step === "refused")
    return (
      <RunRefused
        refused={view}
        {...view.ran}
        {...{ again, off }}
        {...(given ? { words: refusal } : {})}
      />
    );
  const own = { again, off, name };
  if (view.step === "agentChanged")
    return <AgentChanged {...own} help={given ? t("import.given.changedHelp") : undefined} />;
  if (view.step === "failed")
    return <StepFailed {...own} help={given ? t("import.given.failedHelp") : undefined} />;
  if (!given) return <NothingFound {...own} />;
  return (
    <NothingFound {...own} title={t("import.given.nothing")} help={t("import.given.nothingHelp")} />
  );
}

const isOpening = (view: ImportView): boolean => view.step === "ready" && view.opening === true;

/** Read my CVs needs a file that was read, so with none the page offers only Add files. */
const canFind = (view: ImportView): boolean =>
  BEFORE_RUN.has(view.step) && "files" in view && view.files.some((file) => file.state === "read");

/** The first entry with a field Save cannot take, which opens so its field can say so. */
function entryToMend(review: ImportReview, problems: ProblemsByField) {
  const entries = review.groups.flatMap((group) => group.entries);
  return entries.find(({ id }) =>
    // An end to give stands in the row itself, which has no need to open.
    [FIELD.entryName(id), FIELD.entryText(id), FIELD.entrySkills(id)].some(
      (field) => problems[field] !== undefined,
    ),
  )?.id;
}

/** On a CV built with the agent, a notice of a run that failed has the one button for another. */
const canAct = (view: ImportView): boolean =>
  view.step === "review" ||
  (canFind(view) && (givenIn(view) === undefined || view.step === "ready"));

function MainAction({ view, actions, editing, fields, pick }: StepProps) {
  const { t } = useTranslation();
  if (view.step === "review") {
    const save = () => {
      const read = readSave(view.review, fields.fields);
      fields.setProblems("problems" in read ? read.problems : {});
      if ("input" in read) actions?.save(read.input);
      const toMend = "problems" in read ? entryToMend(view.review, read.problems) : undefined;
      if (toMend !== undefined) editing.toggle(toMend);
    };
    const saving = view.saving === true;
    return (
      <Button
        kind="main"
        aria-disabled={saving}
        className="aria-disabled:bg-sunken aria-disabled:text-ink-muted aria-disabled:hover:bg-sunken"
        onClick={saving ? undefined : save}
      >
        {saving ? t("import.saving") : view.given ? t("import.given.save") : t("import.save")}
      </Button>
    );
  }
  return (
    <Button
      kind="main"
      icon={FileSearch}
      disabled={pick.saving || isOpening(view)}
      onClick={actions?.find}
    >
      {givenIn(view) ? t("import.given.find") : t("import.find")}
    </Button>
  );
}

function CvsPage({
  route,
  state,
  action,
  body,
  title,
}: ImportParts & Pick<ImportPageProps, "route" | "state"> & { readonly title: string }) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="cv" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={title} parent={{ name: t("frame.cv"), href: `${base}cv` }}>
          {action}
        </PageHeader>
        {/* Positioned, so the fields' hidden words scroll with their fields. */}
        <div className="relative min-h-0 flex-1 page-scroll overflow-y-auto">
          <div className="mx-auto flex max-w-2xl flex-col px-6 py-6">{body}</div>
        </div>
      </div>
    </AppFrame>
  );
}

/** Adding CVs from files: the person's PDF or DOCX files become CVs and profile entries. */
export function ImportPage(props: ImportPageProps) {
  const { route, actions, opened, state, view, around } = props;
  const { t } = useTranslation();
  const fields = useReviewFields(view?.step === "review" ? view : undefined, actions);
  // An entry of another review can have the same id.
  const review = view?.step === "review" ? view.id : undefined;
  const [open, setOpen] = useState({ review, entry: opened });
  const step = {
    cli: cliOf(state.settings.cliModel),
    pick: useImportPick(state),
    piModel: state.settings.piModel,
    openCodeModel: state.settings.openCode?.model,
    state,
    actions,
    editing: {
      open: open.review === review ? open.entry : undefined,
      toggle: (entry: string | undefined) => setOpen({ review, entry }),
    },
    fields,
  };
  const parts = {
    action: view && canAct(view) ? <MainAction {...step} view={view} /> : null,
    body:
      view === undefined ? null : (
        <div className="flex flex-col gap-6">
          <CameLate files={props.late ?? []} />
          <StepBody {...step} view={view} />
        </div>
      ),
  };
  const title = givenIn(view) ? t("import.given.title") : t("import.title");
  if (around !== undefined) return around(parts);
  return <CvsPage {...{ route, state, title }} {...parts} />;
}
