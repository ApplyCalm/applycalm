import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { FileSearch } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ImportReview } from "../../shared/import-review.ts";
import type { Agent } from "../../shared/job.ts";
import { cliOf } from "../../shared/settings.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { useFrameData } from "../frame/frame-data.ts";
import type { Fields } from "../profile/form-values.ts";
import type { SettingsState } from "../use-settings.ts";
import { Button, PageHeader } from "@applycalm/ui";
import { ChooseFiles } from "./ChooseFiles.tsx";
import { ImportAgent, useImportPick } from "./ImportAgent.tsx";
import type { EntryEditing } from "./FoundRow.tsx";
import { readSave } from "./live.ts";
import { ReadingFiles } from "./ReadingFiles.tsx";
import { ReviewFound } from "./ReviewFound.tsx";
import {
  AgentChanged,
  NothingFound,
  ProviderQuestion,
  RunRefused,
  SaveFailed,
  StepFailed,
} from "./RunNotice.tsx";
import { TrainingNote } from "../workspace/TrainingNote.tsx";
import { BEFORE_RUN, FIELD, type ImportActions, type ImportView, startingFields } from "./view.ts";

export interface ImportPageProps {
  readonly route: string;
  readonly view: ImportView;
  /** What the buttons do, or undefined on a preview page, whose buttons do nothing. */
  readonly actions?: ImportActions;
  /** The entry open for editing as the page starts, for the preview's picture of one. */
  readonly opened?: string | undefined;
  readonly state: SettingsState;
  /** The agent whose answer the page shows, which a notice names. */
  readonly ran?: Agent | undefined;
  /** Another page the import is a part of, as the set-up's. Left out, it has the CVs' own page. */
  readonly around?: ((parts: ImportParts) => ReactNode) | undefined;
}

export interface ImportParts {
  /** The step's main action, or null when the step has it in its body or has none. */
  readonly action: ReactNode;
  readonly body: ReactNode;
}

interface Edits {
  readonly review: ImportReview;
  readonly values: Readonly<Record<string, string>>;
}

/** The review's fields as the person left them, each starting as the agent found it. */
function useReviewFields(review: ImportReview | undefined) {
  const [edits, setEdits] = useState<Edits | undefined>(undefined);
  const [problems, setProblems] = useState<Readonly<Record<string, "required">>>({});
  const start = review === undefined ? {} : startingFields(review);
  const values = edits?.review === review ? (edits?.values ?? {}) : {};
  const fields: Fields = (name) => values[name] ?? start[name] ?? "";
  const change = (name: string, value: string) => {
    if (review === undefined) return;
    setEdits((before) => ({
      review,
      values: { ...(before?.review === review ? before.values : {}), [name]: value },
    }));
  };
  return { fields, change, problems, setProblems };
}

type ReviewState = ReturnType<typeof useReviewFields>;

interface StepProps extends Pick<ImportPageProps, "state" | "ran"> {
  readonly pick: ReturnType<typeof useImportPick>;
  readonly cli?: CliProvider | undefined;
  readonly piModel?: string | undefined;
  readonly openCodeModel?: string | undefined;
  readonly view: ImportView;
  readonly actions: ImportActions | undefined;
  readonly editing: EntryEditing;
  readonly fields: ReviewState;
}

function StepBody(props: StepProps) {
  const { view, actions, editing, fields, openCodeModel, piModel, cli, state, pick } = props;
  if (view.step === "choose") return <ChooseFiles actions={actions} />;
  if (view.step === "review")
    return (
      <div className="flex flex-col gap-6">
        {view.saveFailed ? <SaveFailed /> : null}
        <ReviewFound
          review={view.review}
          editing={editing}
          fields={fields.fields}
          change={fields.change}
          problems={fields.problems}
        />
      </div>
    );
  if (view.step === "reading") return <ReadingFiles files={view.files} actions={actions} />;
  // The notes on Read my CVs and OpenAI say nothing of the service the question is about.
  const asking = view.step === "provider";
  // The note stands above the files, so a long list cannot push it out of sight.
  return (
    <div className="flex flex-col gap-6">
      {view.step === "ready" ? null : (
        <RunNotice view={view} actions={actions} ran={props.ran} pick={pick} />
      )}
      {actions === undefined ? null : <ImportAgent state={state} onPick={pick.onPick} />}
      {piModel || openCodeModel || cli || asking ? null : (
        <TrainingNote
          open={actions === undefined ? undefined : () => window.applycalm.openDataControls()}
        />
      )}
      <ReadingFiles
        files={view.files}
        ready
        asking={asking}
        actions={actions}
        cli={cli}
        piModel={piModel}
        openCodeModel={openCodeModel}
      />
    </div>
  );
}

type NoticeProps = Pick<StepProps, "view" | "actions" | "ran" | "pick">;

function RunNotice({ view, actions, ran, pick }: NoticeProps) {
  const off = pick.saving;
  if (view.step === "provider")
    return (
      <ProviderQuestion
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
        cli={ran?.cli}
        account={ran?.account ?? undefined}
        {...{ again, off }}
      />
    );
  if (view.step === "agentChanged") return <AgentChanged again={again} off={off} />;
  if (view.step === "failed") return <StepFailed again={again} off={off} />;
  return <NothingFound />;
}

/** Read my CVs needs a file that was read, so with none the page offers only Add files. */
const canFind = (view: ImportView): boolean =>
  BEFORE_RUN.has(view.step) && "files" in view && view.files.some((file) => file.state === "read");

/** The first entry whose name Save found empty, which opens so its field can say so. */
function unnamedEntry(review: ImportReview, problems: Readonly<Record<string, "required">>) {
  const entries = review.groups.flatMap((group) => group.entries);
  return entries.find((entry) => problems[FIELD.entryName(entry.id)] !== undefined)?.id;
}

const canAct = (view: ImportView): boolean => view.step === "review" || canFind(view);

function MainAction({ view, actions, editing, fields, pick }: StepProps) {
  const { t } = useTranslation();
  if (view.step === "review") {
    const save = () => {
      const read = readSave(view.review, fields.fields);
      fields.setProblems("problems" in read ? read.problems : {});
      if ("input" in read) actions?.save(read.input);
      const unnamed = "problems" in read ? unnamedEntry(view.review, read.problems) : undefined;
      if (unnamed !== undefined) editing.toggle(unnamed);
    };
    return (
      <Button kind="main" onClick={save}>
        {t("import.save")}
      </Button>
    );
  }
  return (
    <Button kind="main" icon={FileSearch} disabled={pick.saving} onClick={actions?.find}>
      {t("import.find")}
    </Button>
  );
}

function CvsPage({
  route,
  state,
  action,
  body,
}: ImportParts & Pick<ImportPageProps, "route" | "state">) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <AppFrame screen={route} current="cv" state={state}>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={t("import.title")} parent={{ name: t("frame.cv"), href: `${base}cv` }}>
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
  const fields = useReviewFields(view.step === "review" ? view.review : undefined);
  const [open, setOpen] = useState(opened);
  const step = {
    cli: cliOf(state.settings.cliModel),
    ran: props.ran,
    pick: useImportPick(state),
    piModel: state.settings.piModel,
    openCodeModel: state.settings.openCode?.model,
    state,
    view,
    actions,
    editing: { open, toggle: setOpen },
    fields,
  };
  const parts = {
    action: canAct(view) ? <MainAction {...step} /> : null,
    body: <StepBody {...step} />,
  };
  return around === undefined ? <CvsPage route={route} state={state} {...parts} /> : around(parts);
}
