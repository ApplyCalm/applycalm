import { CutText, FOCUS, Icon, IconButton, PAGE_ICON } from "@applycalm/ui";
import { Eye, FileText, X } from "lucide-react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { kilobytes } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { SentDocument } from "./SentDocument.tsx";

interface ListedFile {
  readonly id: string | number;
  readonly name: string;
  readonly size: number;
  /** Opens the preview of a draft's file, for a file that has one. */
  readonly onOpen?: () => void;
}

interface Props {
  readonly files: readonly ListedFile[];
  readonly onRemove?: (id: string) => void;
  readonly compact?: boolean;
  readonly children?: readonly ReactElement[];
}

/** A file of the draft by its name and size, which opens its preview where it has one. */
function DraftFile({ name, size, onOpen }: Omit<ListedFile, "id">) {
  const { t } = useTranslation();
  const said = (
    <>
      <Icon icon={FileText} className={PAGE_ICON.pink} />
      <CutText className="min-w-0 flex-1" text={name} title={name} />
      <span className="shrink-0 text-ink-muted">
        {kilobytes(Math.ceil(size / 1024), useLocale())}
      </span>
    </>
  );
  if (onOpen === undefined)
    return <span className="flex min-w-0 flex-1 items-center gap-2">{said}</span>;
  return (
    <button
      type="button"
      aria-label={t("composer.previewPicture", { name })}
      onClick={(event) => {
        if (event.detail <= 1) onOpen();
      }}
      // The list scrolls and cuts at its edge, so the focus line lies inside.
      className={`group flex h-7 min-w-0 flex-1 items-center gap-2 rounded-control text-start focus-visible:-outline-offset-2! ${FOCUS}`}
    >
      {said}
      <Icon icon={Eye} className="text-ink-muted group-hover:text-ink" />
    </button>
  );
}

export function DocumentList({ files, onRemove, compact, children }: Props) {
  const { t } = useTranslation();
  if (!files.length && !children?.length) return null;
  // A long draft must leave room to write. Sent files scroll with the feed.
  const height = compact ? "max-h-16" : "max-h-24";
  const layout = onRemove
    ? `${height} overflow-y-auto overscroll-contain`
    : "w-80 max-w-full gap-2";
  return (
    <ul aria-label={t("composer.documents")} className={`flex min-w-0 flex-col ${layout}`}>
      {children}
      {files.map(({ id, name, size, onOpen }) =>
        typeof id === "number" ? (
          <SentDocument key={id} id={id} name={name} size={size} />
        ) : (
          <li key={id} className="flex min-w-0 shrink-0 items-center gap-2 text-small">
            <DraftFile name={name} size={size} {...(onOpen ? { onOpen } : {})} />
            {onRemove ? (
              <IconButton
                icon={X}
                name={t("composer.removePicture", { name })}
                onClick={(event) => {
                  if (event.detail <= 1) onRemove(id);
                }}
              />
            ) : null}
          </li>
        ),
      )}
    </ul>
  );
}
