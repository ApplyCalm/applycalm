// What Chromium starts with on Windows, where it draws no tab of a hidden window. A test's window
// shows there with nothing to see (test-run.ts), and these keep its pages as they are on a Mac.

/** The switches of a test's Electron, none of them on another system. */
export const UNSEEN: readonly string[] =
  process.platform === "win32"
    ? [
        // Chromium finds out which windows are covered, and draws nothing in one nobody can see.
        "--disable-features=CalculateNativeWinOcclusion",
        // A PC with no mouse, as over SSH, tells a page that nothing hovers.
        "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4",
      ]
    : [];

/** Windows calls no window covered on a PC without a screen, such as one reached over SSH. */
export const COVERED: readonly "covered"[] = process.platform === "win32" ? [] : ["covered"];

const SHUT = /[\\/](?:LOCK$|(?:GPUPersistentCache|Network)[\\/])/u;

/**
 * Whether Chromium may hold the file shut on Windows while the app runs: an empty lock, or what it
 * keeps itself of shaders and of the network. What looks for private words looks there as well once
 * the app has closed.
 */
export const isShut = (path: string): boolean => process.platform === "win32" && SHUT.test(path);
