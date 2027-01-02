/** Where the app is, as the phone's system names it, such as "active" or "background". */
type State = string | null | undefined;

/** The part of the phone's system that tells the app where it is. */
interface Places {
  readonly currentState: State;
  readonly addEventListener: (
    change: "change",
    hears: (state: State) => void,
  ) => { readonly remove: () => void };
}

/**
 * Runs `begin` once the app is in front for the first time, and gives what stops the wait for it. A
 * press on a notification can start an iPhone's app while the phone is still locked, and its safe
 * opens only once it is unlocked. The app would take the computer and the choices it holds for lost.
 */
export function onceInFront(system: Places, begin: () => void): () => void {
  if (system.currentState === "active") {
    begin();
    return () => undefined;
  }
  const watching = system.addEventListener("change", (state) => {
    if (state !== "active") return;
    watching.remove();
    begin();
  });
  return () => watching.remove();
}
