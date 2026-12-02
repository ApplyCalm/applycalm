import { Check, CircleAlert, FileText, LoaderCircle, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { kilobytes } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { FILES, type ImportFile, type ReadState } from "../preview/data/import.ts";
import { Button, CutText, Dot, Icon } from "@applycalm/ui";

const MARKS: Record<ReadState, { readonly icon: LucideIcon; readonly className: string }> = {
  read: { icon: Check, className: "text-success" },
  sorting: { icon: LoaderCircle, className: "animate-spin text-accent motion-reduce:animate-none" },
  pictures: { icon: CircleAlert, className: "text-danger" },
};

/** Where the file is: a word with its mark, never a colour alone (DESIGN.md, Standing rules). */
function FileState({ state }: { readonly state: ReadState }) {
  const { t } = useTranslation();
  const words: Record<ReadState, string> = {
    read: t("import.read"),
    sorting: t("import.sorting"),
    pictures: t("import.pictures"),
  };
  const mark = MARKS[state];
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-small">
      <Icon icon={mark.icon} className={mark.className} />
      {words[state]}
    </span>
  );
}

function FileRow({ file }: { readonly file: ImportFile }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const failed = file.state === "pictures";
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
            <span>{file.kind}</span>
            <Dot />
            <span className="tabular-nums">{kilobytes(file.kilobytes, language)}</span>
          </span>
        </span>
        <FileState state={file.state} />
      </div>
      {failed ? (
        <div role="alert" className="flex items-start gap-3 ps-11">
          <p className="flex-1 text-small text-ink-muted">{t("import.picturesHelp")}</p>
          <Button kind="plain" aria-label={t("import.removeFile", { file: file.name })}>
            {t("import.remove")}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** The files the person chose, each with how far ApplyCalm and the agent have come with it. */
export function ReadingFiles() {
  const { t } = useTranslation();
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-heading font-medium">{t("import.files")}</h2>
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {FILES.map((file) => (
          <FileRow key={file.name} file={file} />
        ))}
      </ul>
      <p role="status" className="text-small text-ink-muted">
        {t("import.sortingNote")}
      </p>
    </section>
  );
}
