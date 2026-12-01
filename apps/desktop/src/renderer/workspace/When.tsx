import { clock } from "../format.ts";
import { useLanguage } from "../i18n.ts";

/** A time beside a row of the feed, in the language's own form. */
export function When({ at }: { readonly at: Date }) {
  const language = useLanguage();
  return (
    <time
      dateTime={at.toISOString()}
      className="w-16 shrink-0 text-meta text-ink-muted tabular-nums"
    >
      {clock(at, language)}
    </time>
  );
}
