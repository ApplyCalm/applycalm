// The columns of the Usage page's chart, which its table by day shows too.
import type { UsagePrice } from "../../../shared/usage.ts";
import { type Bucket, type Figures, figuresOf, type Group } from "./figures.ts";

export interface Column {
  readonly bucket: Bucket;
  readonly figures: Figures;
  /** The part of each provider that has one in this column. */
  readonly parts: readonly { readonly of: Group["of"]; readonly figures: Figures }[];
}

/** One column for each of `buckets`, from the rows of `providers`. */
export function columnsOf(
  buckets: readonly Bucket[],
  providers: readonly Group[],
  prices: readonly UsagePrice[],
): readonly Column[] {
  const grouped = providers.map(({ of, rows }) => ({
    of,
    byTime: Map.groupBy(rows, ({ at }) => {
      const time = Date.parse(at);
      return buckets.find(({ from, to }) => time >= from && time < to);
    }),
  }));
  return buckets.map((bucket) => {
    const parts = grouped
      .map(({ of, byTime }) => ({ of, rows: byTime.get(bucket) ?? [] }))
      .filter(({ rows }) => rows.length > 0);
    return {
      bucket,
      figures: figuresOf(
        parts.flatMap(({ rows }) => rows),
        prices,
      ),
      parts: parts.map(({ of, rows }) => ({ of, figures: figuresOf(rows, prices) })),
    };
  });
}
