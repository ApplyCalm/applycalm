// Moving one item of a list a person orders, such as a CV's skills.

/** The list with the item at `from` moved to `to`, both places counted from 0. */
export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const left = items.filter((_, at) => at !== from);
  return [...left.slice(0, to), ...items.slice(from, from + 1), ...left.slice(to)];
}

/** The height a row takes on the screen. */
interface Extent {
  readonly top: number;
  readonly bottom: number;
}

/**
 * Whether a row dragged from `from` takes the place of the row at `to` with the pointer at `y`.
 * It does once the pointer is past that row's middle, so two rows of unlike heights do not swap
 * back and forth under a still pointer.
 */
export function passes(from: number, to: number, y: number, row: Extent): boolean {
  const middle = (row.top + row.bottom) / 2;
  if (from === to) return false;
  return from < to ? y >= middle : y <= middle;
}
