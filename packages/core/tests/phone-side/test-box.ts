// The stand-in for the phone's own safe, which only a phone has.
import type { SafeBox } from "../../src/phone-side/kept.ts";

export class TestBox implements SafeBox {
  text: string | null = null;
  /** What the next use of the safe fails with, as when the phone's system refuses it. */
  fault: Error | undefined;
  /** How many removals fail from now on. */
  refuses = 0;
  /** What each write waits for, as a slow safe makes it. */
  slow: Promise<void> = Promise.resolve();
  /** Told that a removal begins, which then waits for its answer. */
  removing?: () => Promise<void>;

  #use(): void {
    const { fault } = this;
    this.fault = undefined;
    if (fault !== undefined) throw fault;
  }

  async read(): Promise<string | null> {
    this.#use();
    return this.text;
  }

  async write(text: string): Promise<void> {
    await this.slow;
    this.#use();
    this.text = text;
  }

  async remove(): Promise<void> {
    if (this.removing) await this.removing();
    this.#use();
    if (this.refuses > 0) {
      this.refuses -= 1;
      throw new Error("The safe is locked.");
    }
    this.text = null;
  }
}
