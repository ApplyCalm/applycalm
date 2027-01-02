import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { TFunction } from "i18next";
import {
  Check,
  CircleAlert,
  FilePlus,
  FileText,
  Globe,
  LoaderCircle,
  type LucideIcon,
  MessageCircleQuestion,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { CV_FILES_MAX } from "@applycalm/core/import-review";
import { CV_FILE_BYTES_MAX } from "../../shared/import.ts";
import { count, kilobytes, type Locale, megabytes } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { cliWords } from "../settings/providers/provider-words.ts";
import { Button, CutText, Dot, Icon, IconButton, PAGE_ICON } from "@applycalm/ui";
import { useRunning } from "../cv-build/use-running.ts";
import { Opening } from "./Opening.tsx";
import type { GivenKind, ImportActions, ImportFile, ReadState } from "./view.ts";
import { whenWords } from "../when-words.ts";

const DONE = { icon: Check, className: "text-success" };
const FAILED = { icon: CircleAlert, className: "text-danger" };
const MARKS: Record<ReadState, { readonly icon: LucideIcon; readonly className: string }> = {
  read: DONE,
  sorting: { icon: LoaderCircle, className: "animate-spin text-link motion-reduce:animate-none" },
  pictures: FAILED,
  unopened: FAILED,
  notCv: FAILED,
  tooBig: FAILED,
  tooMany: FAILED,
  added: FAILED,
};

/** What the person can do about a file ApplyCalm cannot take, for an import or a CV of its own. */
export const fileHelp = (t: TFunction, locale: Locale) => ({
  unopened: t("import.unopenedHelp"),
  notCv: t("import.notCvHelp"),
  tooBig: t("import.tooBigHelp", { size: megabytes(CV_FILE_BYTES_MAX / 1024 / 1024, locale) }),
});

/** The words for each state, and for a file that cannot be used, what the person can do. */
function useStateWords() {
  const { t } = useTranslation();
  const locale = useLocale();
  const words: Record<ReadState, string> = {
    read: t("import.read"),
    sorting: t("import.sorting"),
    pictures: t("import.pictures"),
    unopened: t("import.unopened"),
    notCv: t("import.notCv"),
    tooBig: t("import.tooBig"),
    tooMany: t("import.tooMany"),
    added: t("import.added"),
  };
  const help: Partial<Record<ReadState, string>> = {
    pictures: t("import.picturesHelp"),
    ...fileHelp(t, locale),
    tooMany: t("import.tooManyHelp", { limit: count(CV_FILES_MAX, locale) }),
    added: t("import.addedHelp"),
  };
  return { words, help };
}

/** Where the file is: a word with its mark, never a colour alone (DESIGN.md, Standing rules). */
function FileState({ state, word }: { readonly state: ReadState; readonly word: string }) {
  const mark = MARKS[state];
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-small">
      <Icon icon={mark.icon} className={mark.className} />
      {word}
    </span>
  );
}

function FileFacts({ file }: { readonly file: ImportFile }) {
  const locale = useLocale();
  const facts = [
    file.kind,
    file.kilobytes === undefined ? undefined : kilobytes(file.kilobytes, locale),
  ].filter((fact) => fact !== undefined);
  return (
    <span className="flex items-center gap-2 text-small text-ink-muted">
      {facts.map((fact, at) => (
        <Fragment key={fact}>
          {at > 0 ? <Dot /> : null}
          <span className="tabular-nums">{fact}</span>
        </Fragment>
      ))}
    </span>
  );
}

/** A file, the person's page or their answers. */
export function SourceIcon({ given }: { readonly given: GivenKind | undefined }) {
  if (given === "page") return <Icon icon={Globe} className="text-link" />;
  if (given === "answers")
    return <Icon icon={MessageCircleQuestion} className={PAGE_ICON.copper} />;
  return <Icon icon={FileText} className={PAGE_ICON.pink} />;
}

interface FileRowProps {
  readonly file: ImportFile;
  /** The agent is not at work on the files, so the person can take one out. */
  readonly ready: boolean;
  readonly remove: (() => void) | undefined;
}

function FileRow({ file, ready, remove }: FileRowProps) {
  const { t } = useTranslation();
  const { words, help } = useStateWords();
  const failed = help[file.state];
  const removes = ready && failed !== undefined;
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-control border border-line bg-paper"
        >
          <SourceIcon given={file.given} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <CutText text={file.name} className="text-body font-medium" />
          <FileFacts file={file} />
        </span>
        <FileState
          state={file.state}
          word={
            file.given && file.state === "sorting" ? t("import.given.reading") : words[file.state]
          }
        />
        {ready && failed === undefined && file.given === undefined ? (
          <IconButton
            icon={X}
            name={t("import.removeFile", { file: file.name })}
            onClick={remove}
          />
        ) : null}
      </div>
      {failed === undefined ? null : (
        <div role="alert" className="flex items-start gap-3 ps-11">
          <p className="flex-1 text-small text-ink-muted">{failed}</p>
          {removes ? (
            <Button
              kind="plain"
              aria-label={t("import.removeFile", { file: file.name })}
              onClick={remove}
            >
              {t("import.remove")}
            </Button>
          ) : null}
        </div>
      )}
    </li>
  );
}

interface SortingProps extends Pick<ReadingFilesProps, "files" | "actions" | "since"> {
  readonly stopping: boolean;
}

/** The AI at work on the files: on how many, since when, and Stop. */
function Sorting({ files, actions, since, stopping }: SortingProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [now] = useState(() => new Date());
  const sorted = files.filter((file) => file.state === "sorting").length;
  const given = files.some((file) => file.given !== undefined);
  const time = useRunning(since);
  const at = given ? t("import.given.sortingNote") : t("import.sortingNote");
  return (
    <div className="flex items-start gap-3">
      <div
        role={given ? undefined : "status"}
        className="flex flex-1 flex-col gap-1 text-small text-ink-muted"
      >
        {since === undefined || stopping ? null : (
          <p className="tabular-nums">
            {given
              ? t("import.given.workingFor", { time })
              : t("import.sortingSince", {
                  count: sorted,
                  files: count(sorted, locale),
                  when: whenWords(t, since, now, locale).when,
                })}
          </p>
        )}
        <p role={given ? "status" : undefined}>{stopping ? t("import.stopping") : at}</p>
      </div>
      <Button kind="quiet" icon={Square} disabled={stopping} onClick={actions?.stop}>
        {t("import.stop")}
      </Button>
    </div>
  );
}

interface ReadingFilesProps {
  readonly cli?: CliProvider | undefined;
  readonly piModel?: string | undefined;
  readonly openCodeModel?: string | undefined;
  readonly files: readonly ImportFile[];
  /** The files are read and the agent waits for Read my CVs. */
  readonly ready?: boolean;
  /** More files are being opened. */
  readonly opening?: boolean;
  /** When the AI began to read the files, once that is known. */
  readonly since?: Date | undefined;
  /** The person stopped the AI, whose program has not ended yet. */
  readonly stopping?: boolean;
  /** A question about where the files' text goes stands above them. */
  readonly asking?: boolean;
  readonly actions: ImportActions | undefined;
  /** Who gets the text of a CV built with the agent, in the place of the files' note. */
  readonly note?: string | undefined;
}

type ReadyNoteProps = Pick<
  ReadingFilesProps,
  "note" | "cli" | "piModel" | "openCodeModel" | "asking"
>;

/** Who gets the text at the press. */
function ReadyNote({ note, cli, piModel, openCodeModel, asking }: ReadyNoteProps) {
  const { t } = useTranslation();
  return (
    <p className="min-w-0 flex-1 text-small wrap-anywhere text-ink-muted">
      {note !== undefined
        ? note
        : cli
          ? t("import.cliNote", cliWords(t, cli))
          : piModel
            ? t("import.piNote", { model: piModel })
            : openCodeModel
              ? t("import.openCodeNote", { model: openCodeModel })
              : asking
                ? null
                : t("import.readyNote")}
    </p>
  );
}

/** The way back to the pages or the questions of a CV built with the agent. */
function BackToBuild({
  given,
  actions,
}: Pick<ReadingFilesProps, "actions"> & Pick<ImportFile, "given">) {
  const { t } = useTranslation();
  return (
    <Button kind="quiet" onClick={actions?.removeAll}>
      {given === "page" ? t("import.given.backToPage") : t("import.given.backToAnswers")}
    </Button>
  );
}

/** The files the person chose, each with how far ApplyCalm and the agent have come with it. */
export function ReadingFiles({
  files,
  ready = false,
  asking = false,
  opening = false,
  since,
  stopping = false,
  actions,
  openCodeModel,
  piModel,
  cli,
  note,
}: ReadingFilesProps) {
  const { t } = useTranslation();
  const given = files.find((file) => file.given !== undefined)?.given;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-heading font-medium">
        {given ? t("import.given.files") : t("import.files")}
      </h2>
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {files.map((file) => (
          <FileRow
            key={file.id}
            file={file}
            ready={ready}
            remove={actions === undefined ? undefined : () => actions.remove(file.id)}
          />
        ))}
      </ul>
      {opening ? <Opening /> : null}
      {ready ? (
        <div className="flex items-start gap-3">
          <ReadyNote {...{ note, cli, piModel, openCodeModel, asking }} />
          {given ? <BackToBuild given={given} actions={actions} /> : null}
          <div className={given ? "hidden" : "flex shrink-0 gap-2"}>
            <Button kind="quiet" icon={FilePlus} disabled={opening} onClick={actions?.choose}>
              {t("import.addFiles")}
            </Button>
            <Button kind="quiet" icon={Trash2} onClick={actions?.removeAll}>
              {t("import.removeAll")}
            </Button>
          </div>
        </div>
      ) : (
        <Sorting files={files} actions={actions} since={since} stopping={stopping} />
      )}
    </section>
  );
}
