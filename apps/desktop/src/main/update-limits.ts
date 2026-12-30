// A request of the app's own update has no time limit in Electron, so a connection that goes quiet
// would leave the person at a turning circle for good.

/** Calls `stop` once `ms` pass without a call of `moved`, until `end`. */
export function stallWatch(ms: number, stop: () => void) {
  let timer = setTimeout(stop, ms);
  const end = () => clearTimeout(timer);
  const moved = () => {
    end();
    timer = setTimeout(stop, ms);
  };
  return { moved, end };
}
