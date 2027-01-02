// What the phone asks of the computer and has no answer to yet. Each call comes to an end: an
// answer, a refusal, or not knowing whether the computer carried it out.
import type { CallName, FromComputer, FromPhone } from "../phone-link/messages.ts";
import type { Schema } from "effect";
import type { Clock } from "./clock.ts";

/** How long the computer has to answer. Making the PDF of a CV takes it the longest. */
export const CALL_MS = 30_000;

/** The app asks these by itself: whether the person looks, and where it keeps the computer. It asks
 * them again on each connection, so nobody waits for an answer. */
const BY_ITSELF: ReadonlySet<CallName> = new Set<CallName>(["setLooking", "confirmPlace"]);

export type CallEnd =
  | { readonly state: "done"; readonly value: Schema.Json | undefined }
  | { readonly state: "refused" }
  /** The computer is from before this call, so it was not asked. */
  | { readonly state: "updateComputer" }
  /** The connection ended, or the time was over. The computer may still have done it. */
  | { readonly state: "unknown" };

type Answer = Extract<FromComputer, { readonly type: "answer" }>;

export class Calls {
  readonly #clock: Clock;
  readonly #waiting = new Map<number, (end: CallEnd) => void>();
  /** Those of them that the person waits for. */
  readonly #persons = new Set<number>();
  /** Never used again, so a late answer from an earlier connection ends no other call. */
  #last = 0;

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  /** Sends one call with `send`. It never fails, and nothing sends it a second time. */
  make(
    send: (call: FromPhone) => Promise<void>,
    name: CallName,
    input: Schema.Json | undefined,
  ): Promise<CallEnd> {
    this.#last += 1;
    const id = this.#last;
    if (!BY_ITSELF.has(name)) this.#persons.add(id);
    return new Promise((resolve) => {
      const stopWaiting = this.#clock.after(CALL_MS, () => this.#end(id, { state: "unknown" }));
      this.#waiting.set(id, (end) => {
        stopWaiting();
        resolve(end);
      });
      // The computer takes a call that needs no input only without one, and `null` is one.
      const call = { type: "call", id, name, ...(input === undefined ? {} : { input }) } as const;
      send(call).catch(() => this.#end(id, { state: "unknown" }));
    });
  }

  /** Whether an answer to something the person did is still to come. */
  get waits(): boolean {
    return this.#persons.size > 0;
  }

  answered(answer: Answer): void {
    this.#end(
      answer.id,
      answer.done ? { state: "done", value: answer.value } : { state: "refused" },
    );
  }

  /** The connection is over, and with it every answer still to come. */
  lost(): void {
    for (const id of this.#waiting.keys()) this.#end(id, { state: "unknown" });
  }

  #end(id: number, end: CallEnd): void {
    const over = this.#waiting.get(id);
    this.#waiting.delete(id);
    this.#persons.delete(id);
    over?.(end);
  }
}
