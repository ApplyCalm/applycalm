/**
 * The mode `stat` gives for a file or folder the app made with `mode`. Windows keeps no Unix modes
 * and answers 0o666 for whatever may be written, and there the person's own profile folder, not
 * the mode, keeps other people out.
 */
export const keptMode = (mode: number): number => (process.platform === "win32" ? 0o666 : mode);
