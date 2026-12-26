// The rows of two versions of a CV that stand side by side, so each section starts beside its own.

interface SharedRows {
  readonly count: number;
  /** The row of each section, counted from 1. */
  readonly first: readonly number[];
  readonly fork: readonly number[];
}

/** One row for a section both have, by its heading. Each version keeps the order of its own. */
export function sharedRows(first: readonly string[], fork: readonly string[]): SharedRows {
  const rows: { first: number[]; fork: number[] } = { first: [], fork: [] };
  let count = 0;
  while (rows.first.length < first.length || rows.fork.length < fork.length) {
    count += 1;
    const [one, two] = [first[rows.first.length], fork[rows.fork.length]];
    const alone = one === undefined || fork.includes(one, rows.fork.length + 1);
    if (one === two) {
      rows.first.push(count);
      rows.fork.push(count);
    } else if (alone && two !== undefined) rows.fork.push(count);
    else rows.first.push(count);
  }
  return { count, ...rows };
}
