// The choice of files that another page's button asked for. The import's page opens the system's
// dialog itself, so it is there to say when that fails.
let asked = false;

/** The import's page asks for files as it opens. */
export function askForFiles(): void {
  asked = true;
}

/** Whether files were asked for, once. */
export function takeAskForFiles(): boolean {
  const was = asked;
  asked = false;
  return was;
}
