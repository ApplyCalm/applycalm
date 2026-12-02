import {
  Check,
  CircleAlert,
  FilePlus,
  FileText,
  LoaderCircle,
  type LucideIcon,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { CV_FILE_BYTES_MAX, CV_FILES_MAX } from "../../shared/import.ts";
import { count, kilobytes, megabytes } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { FILES, type ImportFile, type ReadState } from "../preview/data/import.ts";
import { Button, CutText, Dot, Icon, IconButton } from "@applycalm/ui";

const DONE = { icon: Check, className: "text-success" };
const FAILED = { icon: CircleAlert, className: "text-danger" };
const MARKS: Record<ReadState, { readonly icon: LucideIcon; readonly className: string }> = {
  read: DONE,
  sorting: { icon: LoaderCircle, className: "animate-spin text-accent motion-reduce:animate-none" },
  pictures: FAILED,
  unopened: FAILED,
  notCv: FAILED,
  tooBig: FAILED,
  tooMany: FAILED,
  added: FAILED,
};

/** The words for each state, and for a file that cannot be used, what the person can do. */
function useStateWords() {
  const { t } = useTranslation();
  const language = useLanguage();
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
    unopened: t("import.unopenedHelp"),
    notCv: t("import.notCvHelp"),
    tooBig: t("import.tooBigHelp", { size: megabytes(CV_FILE_BYTES_MAX / 1024 / 1024, language) }),
    tooMany: t("import.tooManyHelp", { limit: count(CV_FILES_MAX, language) }),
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

interface FileRowProps {
  readonly file: ImportFile;
  /** Before Find entries, when the person can still take a file out. */
  readonly ready: boolean;
}

function FileRow({ file, ready }: FileRowProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { words, help } = useStateWords();
  const failed = help[file.state];
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-control border border-line bg-paper text-ink-muted"
        >
          <Icon icon={FileText} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <CutText text={file.name} className="text-body font-medium" />
          <span className="flex items-center gap-2 text-small text-ink-muted">
            {file.kind === undefined ? null : (
              <>
                <span>{file.kind}</span>
                <Dot />
              </>
            )}
            <span className="tabular-nums">{kilobytes(file.kilobytes, language)}</span>
          </span>
        </span>
        <FileState state={file.state} word={words[file.state]} />
        {ready && failed === undefined ? (
          <IconButton icon={X} name={t("import.removeFile", { file: file.name })} />
        ) : null}
      </div>
      {failed === undefined ? null : (
        <div role="alert" className="flex items-start gap-3 ps-11">
          <p className="flex-1 text-small text-ink-muted">{failed}</p>
          <Button kind="plain" aria-label={t("import.removeFile", { file: file.name })}>
            {t("import.remove")}
          </Button>
        </div>
      )}
    </li>
  );
}

interface ReadingFilesProps {
  readonly files?: readonly ImportFile[];
  /** The files are read and the agent waits for Find entries. */
  readonly ready?: boolean;
}

/** The files the person chose, each with how far ApplyCalm and the agent have come with it. */
export function ReadingFiles({ files = FILES, ready = false }: ReadingFilesProps) {
  const { t } = useTranslation();
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-heading font-medium">{t("import.files")}</h2>
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {files.map((file) => (
          <FileRow key={file.id} file={file} ready={ready} />
        ))}
      </ul>
      {ready ? (
        <div className="flex items-start gap-3">
          <p className="flex-1 text-small text-ink-muted">{t("import.readyNote")}</p>
          <Button kind="quiet" icon={FilePlus}>
            {t("import.addFiles")}
          </Button>
        </div>
      ) : (
        <p role="status" className="text-small text-ink-muted">
          {t("import.sortingNote")}
        </p>
      )}
    </section>
  );
}
