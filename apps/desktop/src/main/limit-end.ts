// How an app looks from outside that the limit of its quit ended (quit-limit.ts), for the scripts and
// tests that start one.

/** Seconds after its quit. Chromium gives its network process 10 of them to save cookies. */
export const LIMIT_S = 12;

/** What the limit sends. Nothing else does, and macOS writes no crash report for it. */
export const LIMIT_SIGNAL = "SIGALRM";

/**
 * The code an app ended with, 0 for a quit its limit ended, and null after any other signal. Only a
 * Mac has the limit.
 */
export const codeOfEnd = (
  code: number | null,
  signal: NodeJS.Signals | null,
  system: NodeJS.Platform = process.platform,
): number | null => (system === "darwin" && signal === LIMIT_SIGNAL ? 0 : code);
