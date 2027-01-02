// The open socket of a phone, whichever way it came: over the person's own networks
// (phone-listener.ts) or through ApplyCalm's own server (meeting-line.ts).
import type { Wire } from "@applycalm/core/phone-link/link";
import type { WebSocket } from "@effect/platform-node/NodeWS";

/** How long the other side has to answer a close before the socket is cut. */
const CLOSE_MS = 1000;
/** The most that may wait for a slow phone: twice the longest message a phone takes. */
const WAITING_MAX = 8 * 1024 * 1024;

export interface Caller {
  readonly wire: Wire;
  /** Ends the caller's five seconds, once it is known or the person is asked about it. */
  readonly known: () => void;
  /** This computer's own address and port that it called, or undefined through ApplyCalm's own
   * server. */
  readonly at: CameTo | undefined;
}

export interface CameTo {
  readonly host: string;
  readonly port: number;
}

/** What a connection does with what its caller sends. */
export interface Visit {
  /** Takes one message, and ends once it is dealt with. The next one is read after that. */
  readonly receive: (frame: Uint8Array) => Promise<void>;
  /** The five seconds are over and the caller is still not known. */
  readonly late: () => void;
  readonly gone: () => void;
}

/** Sends to `phone`, and cuts off one that reads too slowly. */
export function wireOf(phone: WebSocket): Wire {
  return {
    send: (frame) => {
      phone.send(frame);
      if (phone.bufferedAmount > WAITING_MAX) phone.terminate();
    },
    close: () => {
      // What was sent before still leaves, such as the word that a phone is refused.
      phone.close();
      const cut = setTimeout(() => phone.terminate(), CLOSE_MS);
      phone.once("close", () => clearTimeout(cut));
      phone.resume();
    },
  };
}

/**
 * Gives `visit` what `phone` says, one message after another, and the end of the socket. It answers
 * whether a message is still dealt with now, while nothing more of the phone is read.
 */
export function readsPhone(
  phone: WebSocket,
  visit: Pick<Visit, "receive" | "gone">,
  failed: (error: unknown) => void,
): () => boolean {
  let waiting = 0;
  const dealtWith = () => {
    waiting -= 1;
    if (waiting === 0) phone.resume();
  };
  phone.on("message", (data, isBinary) => {
    if (!isBinary || !(data instanceof Uint8Array)) {
      phone.terminate();
      return;
    }
    waiting += 1;
    phone.pause();
    void visit
      .receive(data)
      .catch((error: unknown) => {
        phone.terminate();
        failed(error);
      })
      .finally(dealtWith);
  });
  // Such as a message over the limit. The socket closes after it, and `gone` hears that.
  phone.on("error", () => phone.terminate());
  phone.on("close", () => visit.gone());
  return () => waiting > 0;
}
