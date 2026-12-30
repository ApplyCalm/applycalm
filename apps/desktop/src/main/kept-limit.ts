// How many pages that wait for the person stay open, by the memory of the computer (ARCHITECTURE
// §4.1). The owner chose on 2026-12-30 that the limit follows it.

const MEGABYTE = 1024 * 1024;

/**
 * What the tabs of one application may take: the page of its form and one or two beside it. Forty
 * saved forms of real employers took about 50 MB each and the largest 118 MB, without some of the
 * scripts a live page loads.
 */
const FORM_BYTES = 150 * MEGABYTE;

/** The part of the memory all of them may take: one in so many. */
const SHARE = 4;

const FEWEST = 5;
const MOST = 100;

/** The applications whose pages stay, besides those that turns work in, on a computer with `memory` bytes. */
export const mostKept = (memory: number): number =>
  Math.min(MOST, Math.max(FEWEST, Math.floor(memory / SHARE / FORM_BYTES)));
