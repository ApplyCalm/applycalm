import { compact, type Locale, percent } from "../../format.ts";
import type { Figures } from "./figures.ts";
import { UsageBar } from "./UsageBar.tsx";
import { kindWords, type Speak } from "./usage-words.ts";

/** What part of all tokens one kind is, as a bar and in percent. */
function Share({ share, locale }: { readonly share: number; readonly locale: Locale }) {
  return (
    <span className="flex items-center gap-3">
      <UsageBar share={share} />
      <span className="w-12 text-end text-ink-muted tabular-nums rtl:text-start">
        {percent(share, locale)}
      </span>
    </span>
  );
}

/** Tokens by kind, in a table whose bars show each one's share. */
export function UsageKinds({
  speak,
  figures,
  tool,
}: {
  readonly speak: Speak;
  readonly figures: Figures;
  /** The tool's name, where the figures are of one tool alone. */
  readonly tool?: string;
}) {
  const { t, locale } = speak;
  const all = figures.tokens ?? 0;
  const thinking =
    tool === undefined
      ? t("usage.kinds.thinkingHidden")
      : t("usage.kinds.thinkingHiddenBy", { name: tool });
  const cache =
    tool === undefined
      ? t("usage.kinds.cacheHidden")
      : t("usage.kinds.cacheHiddenBy", { name: tool });
  return (
    <div data-part="usage-kinds" className="flex flex-col gap-2">
      <table className="w-full text-small">
        <caption className="sr-only">{t("usage.kinds.title")}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">{t("usage.kinds.kind")}</th>
            <th scope="col">{t("usage.kinds.share")}</th>
            <th scope="col">{t("usage.tokens")}</th>
          </tr>
        </thead>
        <tbody>
          {kindWords(t).map(({ kind, name }) => {
            const value = figures.kinds[kind];
            return (
              <tr key={kind}>
                <th scope="row" className="w-48 py-1.5 text-start font-normal text-ink">
                  {name}
                </th>
                <td className="px-4 py-1.5">
                  {value === null ? null : (
                    <Share share={all === 0 ? 0 : value / all} locale={locale} />
                  )}
                </td>
                <td className="w-24 py-1.5 text-end text-ink tabular-nums">
                  {value === null ? t("usage.untold") : compact(value, locale)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {figures.thinkingHidden ? <p className="text-small text-ink-muted">{thinking}</p> : null}
      {figures.cacheHidden ? <p className="text-small text-ink-muted">{cache}</p> : null}
    </div>
  );
}
