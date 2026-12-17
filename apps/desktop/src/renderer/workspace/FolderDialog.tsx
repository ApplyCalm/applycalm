import { useEffect, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, CheckboxField, Dialog } from "@applycalm/ui";
import { Paperclip } from "lucide-react";
import { count } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { type FolderSource, listFolder } from "./folder-files.ts";

export interface FolderPicker {
  readonly source: FolderSource | undefined;
  readonly choose: (source: FolderSource) => void;
  readonly close: (event: Event) => void;
}

interface Props {
  readonly picker: FolderPicker;
  readonly attach: (files: readonly File[]) => void;
  readonly field: RefObject<HTMLTextAreaElement | null>;
}

function useFolderFiles(source: FolderSource | undefined) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listFolder>> | "reading">("reading");
  useEffect(() => {
    if (!source) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const list = async () => {
      try {
        const result = await listFolder(source, signal);
        if (!signal.aborted) setRows(result);
      } catch (error) {
        if (!signal.aborted || error !== signal.reason) throw error;
      }
    };
    void list();
    return () => controller.abort();
  }, [source]);
  return { rows, clear: () => setRows("reading") };
}

function FilePath({ path }: { readonly path: string }) {
  const folders = path.split(/(?<=\/)/u);
  const name = folders.pop();
  return (
    <span dir="ltr" className="whitespace-pre-wrap">
      {folders.map((folder, index) => (
        <bdi dir="ltr" key={index}>
          {folder}
        </bdi>
      ))}
      {name}
    </span>
  );
}

const PAGE_SIZE = 200;

function FolderPages({
  page,
  pages,
  selected,
  move,
}: {
  readonly page: number;
  readonly pages: number;
  readonly selected: number;
  readonly move: (page: number) => void;
}) {
  const { t } = useTranslation();
  const language = useLanguage();
  const disabled = "disabled:bg-sunken disabled:text-line-strong";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="status" className="me-auto text-small text-ink-muted">
        {t("composer.folderPage", {
          page: count(page + 1, language),
          pages: count(pages, language),
          selected: count(selected, language),
        })}
      </p>
      <Button
        size="small"
        className={disabled}
        disabled={page === 0}
        onClick={() => move(page - 1)}
      >
        {t("composer.folderPrevious")}
      </Button>
      <Button
        size="small"
        className={disabled}
        disabled={page + 1 === pages}
        onClick={() => move(page + 1)}
      >
        {t("composer.folderNext")}
      </Button>
    </div>
  );
}

function FileList({
  rows,
  selected,
  select,
}: {
  readonly rows: ReturnType<typeof useFolderFiles>["rows"];
  readonly selected: readonly File[];
  readonly select: (file: File, checked: boolean) => void;
}) {
  const { t } = useTranslation();
  const [page, move] = useState(0);
  if (rows === "reading") return <p role="status">{t("composer.readFolder")}</p>;
  const { files, incomplete } = rows;
  if (incomplete && !files.length)
    return (
      <p role="alert" className="text-danger">
        {t("composer.folderFailed")}
      </p>
    );
  if (files.length === 0) return <p role="status">{t("composer.folderEmpty")}</p>;
  const start = page * PAGE_SIZE;
  const pages = Math.ceil(files.length / PAGE_SIZE);
  const checkedFiles = new Set(selected);
  return (
    <>
      {incomplete ? (
        <p role="alert" className="text-small text-danger">
          {t("composer.folderPartial")}
        </p>
      ) : null}
      {pages > 1 ? (
        <FolderPages page={page} pages={pages} selected={selected.length} move={move} />
      ) : null}
      <ul
        key={page}
        className="flex max-h-80 shrink-0 flex-col gap-3 overflow-y-auto overscroll-contain py-1 pe-4 text-start [overflow-wrap:anywhere] [&_label]:[direction:ltr] [&_label]:[text-align:-webkit-match-parent] [&_[role=checkbox]]:focus-visible:-outline-offset-2"
      >
        {files.slice(start, start + PAGE_SIZE).map(({ file, path }, index) => (
          <li key={index}>
            <CheckboxField
              label={<FilePath path={path} />}
              defaultChecked={checkedFiles.has(file)}
              onCheckedChange={(checked) => select(file, checked)}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

export function FolderDialog({ picker, attach, field }: Props) {
  const { t } = useTranslation();
  const { rows, clear } = useFolderFiles(picker.source);
  const [selected, setSelected] = useState<readonly File[]>([]);
  const close = (event: Event) => {
    clear();
    setSelected([]);
    picker.close(event);
  };
  const keep = (event: Event) => {
    attach(selected);
    close(event);
  };
  return (
    <Dialog
      title={t("composer.chooseFiles")}
      description={t("composer.folderHint")}
      open={picker.source !== undefined}
      onClose={close}
      focusAfter={field}
      footer={
        <>
          <Button onClick={(event) => close(event.nativeEvent)}>
            {t("composer.cancelFolder")}
          </Button>
          <Button
            kind="main"
            icon={Paperclip}
            disabled={!selected.length}
            onClick={(event) => keep(event.nativeEvent)}
          >
            {t("composer.attachSelected")}
          </Button>
        </>
      }
    >
      <FileList
        rows={rows}
        selected={selected}
        select={(file, checked) =>
          setSelected((current) =>
            checked ? [...current, file] : current.filter((item) => item !== file),
          )
        }
      />
    </Dialog>
  );
}
