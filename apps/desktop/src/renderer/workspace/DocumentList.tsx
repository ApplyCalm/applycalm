import { CutText, Icon, IconButton } from "@applycalm/ui";
import { FileText, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { kilobytes } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import { SentDocument } from "./SentDocument.tsx";

interface Props {
  readonly files: readonly {
    readonly id: string | number;
    readonly name: string;
    readonly size: number;
  }[];
  readonly onRemove?: (id: string) => void;
}

export function DocumentList({ files, onRemove }: Props) {
  const { t } = useTranslation();
  const language = useLanguage();
  if (!files.length) return null;
  // A long draft must leave room to write. Sent files scroll with the feed.
  const layout = onRemove ? "max-h-24 overflow-y-auto overscroll-contain" : "w-80 max-w-full gap-2";
  return (
    <ul aria-label={t("composer.documents")} className={`flex min-w-0 flex-col ${layout}`}>
      {files.map(({ id, name, size }) =>
        typeof id === "number" ? (
          <SentDocument key={id} id={id} name={name} size={size} />
        ) : (
          <li key={id} className="flex min-w-0 shrink-0 items-center gap-2 text-small">
            <Icon icon={FileText} className="text-ink-muted" />
            <CutText className="min-w-0 flex-1" text={name} title={name} />
            <span className="shrink-0 text-ink-muted">
              {kilobytes(Math.ceil(size / 1024), language)}
            </span>
            {onRemove ? (
              <IconButton
                icon={X}
                name={t("composer.removePicture", { name })}
                onClick={() => onRemove(id)}
              />
            ) : null}
          </li>
        ),
      )}
    </ul>
  );
}
