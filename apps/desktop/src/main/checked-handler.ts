import { Schema } from "effect";
import { isAppAddress } from "./app-address.ts";
import { type Asker, THE_PAGE } from "./asker.ts";

/** Where an IPC call came from, as Electron reports it. */
export interface Sender {
  /** The id of the app's page, or undefined once its window is closed. */
  readonly appPageId: number | undefined;
  readonly senderId: number;
  readonly fromMainFrame: boolean;
  /** The address the sending frame shows, or undefined when the frame is gone. */
  readonly frameAddress: string | undefined;
}

/** True only for the main frame of the app's own page, while it shows the app's address. */
export function isAppPage(sender: Sender): boolean {
  return (
    sender.appPageId !== undefined &&
    sender.senderId === sender.appPageId &&
    sender.fromMainFrame &&
    sender.frameAddress !== undefined &&
    isAppAddress(sender.frameAddress)
  );
}

/**
 * Wraps an IPC handler so that it runs only for the app's own page, and only on input its schema
 * accepts (rule 26). The page and any frame in it are untrusted callers. A phone's call is checked
 * the same way, and `run` hears who asks.
 */
export function checkedHandler<T, R>(
  input: Schema.ConstraintDecoder<T>,
  run: (value: T, asker: Asker) => R | Promise<R>,
): (trusted: boolean, raw: unknown, asker?: Asker) => Promise<R> {
  const decode = Schema.decodeUnknownSync(input);
  return async (trusted, raw, asker = THE_PAGE) => {
    if (!trusted) throw new Error("The sender is not the app's own page.");
    return run(decode(raw), asker);
  };
}
