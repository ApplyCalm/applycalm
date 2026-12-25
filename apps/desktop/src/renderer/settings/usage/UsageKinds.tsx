import { compact, percent } from "../../format.ts";
import type { Figures } from "./figures.ts";
import { UsageBar } from "./UsageBar.tsx";
import { kindWords, type Speak } from "./usage-words.ts";

/** Tokens by kind, in a table whose bars show each one's share. */
export function UsageKinds({
  speak,
  figures,
}: {
  readonly speak: Speak;
  readonly figures: Figures;
}) {
  const { t, locale } = speak;
  const all = figures.tokens ?? 0;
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
            const share = value === null || all === 0 ? 0 : value / all;
            return (
              <tr key={kind}>
                <th scope="row" className="w-48 py-1.5 text-start font-normal text-ink">
                  {name}
                </th>
                <td className="px-4 py-1.5">
                  <span className="flex items-center gap-3">
                    <UsageBar share={share} />
                    <span className="w-12 text-end text-ink-muted tabular-nums">
                      {value === null ? null : percent(share, locale)}
                    </span>
                  </span>
                </td>
                <td className="w-24 py-1.5 text-end text-ink tabular-nums">
                  {value === null ? t("usage.untold") : compact(value, locale)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {figures.thinkingHidden ? (
        <p className="text-small text-ink-muted">{t("usage.kinds.thinkingHidden")}</p>
      ) : null}
      {figures.cacheHidden ? (
        <p className="text-small text-ink-muted">{t("usage.kinds.cacheHidden")}</p>
      ) : null}
    </div>
  );
}
