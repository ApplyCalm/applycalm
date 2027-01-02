// What Chromium starts with on Windows and Linux, where it draws no tab of a hidden window. A test's
// window shows there with no page to see (test-run.ts), and these keep its pages as they are on a Mac.

const SWITCHES: Readonly<Partial<Record<NodeJS.Platform, readonly string[]>>> = {
  win32: [
    // Chromium finds out which windows are covered, and draws nothing in one nobody can see.
    "--disable-features=CalculateNativeWinOcclusion",
    // A PC with no mouse, as over SSH, tells a page that nothing hovers.
    "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4",
  ],
  // Letters get coloured edges for an LCD screen, which a test that counts coloured dots would count.
  linux: ["--disable-lcd-text"],
};

/** The switches of a test's Electron, none of them on a Mac. */
export const UNSEEN: readonly string[] = SWITCHES[process.platform] ?? [];

/**
 * Windows calls no window covered on a PC without a screen, such as one reached over SSH, and X11
 * never does.
 */
export const COVERED: readonly "covered"[] = process.platform === "darwin" ? ["covered"] : [];

const SHUT = /[\\/](?:LOCK$|(?:GPUPersistentCache|Network)[\\/])/u;

/**
 * Whether Chromium may hold the file shut on Windows while the app runs: an empty lock, or what it
 * keeps itself of shaders and of the network. What looks for private words looks there as well once
 * the app has closed.
 */
export const isShut = (path: string): boolean => process.platform === "win32" && SHUT.test(path);
