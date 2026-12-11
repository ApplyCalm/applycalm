// A change the tab tells once a turn of the main loop (ARCHITECTURE §4.1). A page may set its title
// thousands of times a second, and each would otherwise send the app's page the tabs' state.

/** Runs `run` once in the next turn of the main loop, however often it is asked for in this one. */
export function onceATurn(run: () => void): () => void {
  let asked = false;
  return () => {
    if (asked) return;
    asked = true;
    setImmediate(() => {
      asked = false;
      run();
    });
  };
}
