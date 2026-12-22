import { clock } from "../format.ts";
import { useLocale } from "../i18n.ts";

/** A time beside a row of the feed, in the language's own form. */
export function When({ at }: { readonly at: Date }) {
  const locale = useLocale();
  return (
    <time
      dateTime={at.toISOString()}
      className="w-time shrink-0 text-meta text-ink-muted tabular-nums"
    >
      {clock(at, locale)}
    </time>
  );
}
