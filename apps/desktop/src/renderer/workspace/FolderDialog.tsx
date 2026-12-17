import { useEffect, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, CheckboxField, Dialog } from "@applycalm/ui";
import { Paperclip } from "lucide-react";
import { type FolderFile, type FolderSource, listFolder } from "./folder-files.ts";

export interface FolderPicker {
  readonly source: FolderSource | undefined;
  readonly choose: (source: FolderSource | undefined) => void;
}

interface Props {
  readonly picker: FolderPicker;
  readonly attach: (files: readonly File[]) => void;
  readonly field: RefObject<HTMLTextAreaElement | null>;
}

function useFolderFiles(source: FolderSource | undefined) {
  const [rows, setRows] = useState<readonly FolderFile[] | "reading" | "failed">("reading");
  useEffect(() => {
    if (!source) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const list = async () => {
      try {
        const files = await listFolder(source, signal);
        if (!signal.aborted) setRows(files);
      } catch (error) {
        if (!(error instanceof DOMException)) throw error;
        if (!signal.aborted) setRows("failed");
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

function FileList({
  rows,
  select,
}: {
  readonly rows: ReturnType<typeof useFolderFiles>["rows"];
  readonly select: (file: File, checked: boolean) => void;
}) {
  const { t } = useTranslation();
  if (rows === "reading") return <p role="status">{t("composer.readFolder")}</p>;
  if (rows === "failed")
    return (
      <p role="alert" className="text-danger">
        {t("composer.folderFailed")}
      </p>
    );
  if (rows.length === 0) return <p role="status">{t("composer.folderEmpty")}</p>;
  return (
    <ul className="flex max-h-80 shrink-0 flex-col gap-3 overflow-y-auto overscroll-contain py-1 pe-4 text-start [overflow-wrap:anywhere] [&_label]:[direction:ltr] [&_label]:[text-align:-webkit-match-parent] [&_[role=checkbox]]:focus-visible:-outline-offset-2">
      {rows.map(({ file, path }, index) => (
        <li key={index}>
          <CheckboxField
            label={<FilePath path={path} />}
            onCheckedChange={(checked) => select(file, checked)}
          />
        </li>
      ))}
    </ul>
  );
}

export function FolderDialog({ picker, attach, field }: Props) {
  const { t } = useTranslation();
  const { rows, clear } = useFolderFiles(picker.source);
  const [selected, setSelected] = useState<readonly File[]>([]);
  const close = () => {
    clear();
    setSelected([]);
    picker.choose(undefined);
  };
  const keep = () => {
    attach(selected);
    close();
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
          <Button onClick={close}>{t("composer.cancelFolder")}</Button>
          <Button kind="main" icon={Paperclip} disabled={!selected.length} onClick={keep}>
            {t("composer.attachSelected")}
          </Button>
        </>
      }
    >
      <FileList
        rows={rows}
        select={(file, checked) =>
          setSelected((current) =>
            checked ? [...current, file] : current.filter((item) => item !== file),
          )
        }
      />
    </Dialog>
  );
}
