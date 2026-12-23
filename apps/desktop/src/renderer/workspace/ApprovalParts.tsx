// The parts of a card that shows what the agent asks before it acts (ApprovalCard.tsx), each under
// its own label.
import { type ReactNode, use } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { roomAt, ShownRoom } from "./approval-shown.ts";
import { LineText, LongText, ScrollBox } from "./ApprovalText.tsx";

interface PartProps {
  readonly label: string;
  readonly children: ReactNode;
}

export function Part({ label, children }: PartProps) {
  return (
    <>
      <h3 className="mt-3 text-small font-medium text-ink-muted">{label}</h3>
      {children}
    </>
  );
}

interface TextProps {
  readonly label: string;
  readonly text: string | undefined;
}

/** A folder, a site or a tool's name under its label, or nothing. */
export function Line({ label, text }: TextProps) {
  if (text === undefined) return null;
  return (
    <Part label={label}>
      <p className="mt-1 text-body">
        <LineText text={text} />
      </p>
    </Part>
  );
}

/** A command, or `words`, under its label, or nothing. */
export function Text({ label, text, words = false }: TextProps & { readonly words?: boolean }) {
  if (text === undefined) return null;
  return (
    <Part label={label}>
      <LongText text={text} label={label} words={words} />
    </Part>
  );
}

export interface Row {
  /** What the agent wants to do there. */
  readonly does: string;
  readonly path?: string;
  /** The words for a place its harness names with no path. */
  readonly place?: string;
  /** Where a file it moves goes. */
  readonly to?: string | undefined;
}

export function Rows({ label, rows }: { readonly label: string; readonly rows: readonly Row[] }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const most = use(ShownRoom).rows;
  const more = rows.length - most;
  if (rows.length === 0) return null;
  return (
    <Part label={label}>
      <ScrollBox label={label} fromEnd={more <= 0 && rows.length > roomAt(0).rows}>
        <ul className="flex flex-col gap-1">
          {rows.slice(0, most).map(({ does, path, place, to }, index) => (
            <li key={index} className="flex flex-wrap gap-x-2">
              <span className="text-ink-muted">{does}</span>
              {path === undefined ? null : <LineText text={path} />}
              {place === undefined ? null : <span className="min-w-0">{place}</span>}
              {to === undefined ? null : (
                <>
                  <span className="text-ink-muted">{t("approval.move")}</span>
                  <LineText text={to} />
                </>
              )}
            </li>
          ))}
        </ul>
      </ScrollBox>
      {more > 0 ? (
        <p className="mt-1 text-small text-attention">
          {t("approval.notShown", { number: count(more, locale) })}
        </p>
      ) : null}
    </Part>
  );
}
