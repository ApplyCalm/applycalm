// The way a message an agent wrote for another application takes once the person said yes to it
// (sent-on.ts): the one of a message they send there, which the page's calls have (message-ipc.ts).

/** Keeps a message for `application` with `keep`, which says whether it starts the turn that is due. */
type PassesOn = (application: number, keep: () => Promise<boolean>) => Promise<void>;

/** Keeps the message alone, while no page is there to show it. */
const alone: PassesOn = async (_, keep) => {
  await keep();
};

function passesOn() {
  let take = alone;
  return {
    pass: ((application, keep) => take(application, keep)) satisfies PassesOn,
    /** Names what takes the messages, once the page's calls are served. */
    serve: (taker: PassesOn): void => {
      take = taker;
    },
  };
}

/** The messages of this program's turns. */
export const passes = passesOn();
