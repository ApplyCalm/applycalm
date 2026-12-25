// The columns of the Usage page's chart, which its table by day shows too.
import type { UsagePrice } from "../../../shared/usage.ts";
import { type Bucket, type Figures, figuresOf, type Group, within } from "./figures.ts";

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
  return buckets.map((bucket) => {
    const parts = providers
      .map(({ of, rows }) => ({ of, rows: within(bucket, rows) }))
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
