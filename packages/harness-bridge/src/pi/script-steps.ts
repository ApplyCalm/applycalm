// The steps that Pi's scripts take with the person's own setup (ARCHITECTURE §3.3, "What Pi asks").
// Pi starts them side by side, and does not say that a question of a script that ended is void. The
// owner reads every change to this file line by line (rule 28).
import { NO, YES } from "./own-extension.ts";

interface Allowed {
  readonly call: string;
  /** Whether it changes a file. */
  readonly changes: boolean;
  readonly isScript?: boolean;
}
interface ScriptStep extends Allowed {
  /** The call of the script that takes it. */
  readonly script: string;
}

export class ScriptSteps {
  readonly #calls = new Map<string, AbortController>();
  /** The steps that run beside others, and whether each changes a file. */
  readonly #running = new Map<string, boolean>();
  /** The steps without a card, the first to come before the others. */
  readonly #waiting = new Set<{ readonly changes: boolean; readonly goes: () => void }>();
  #isAsking = false;

  /** What aborts as Pi is done with `call`. */
  #over(call: string): AbortController {
    const over = this.#calls.get(call) ?? new AbortController();
    this.#calls.set(call, over);
    return over;
  }

  /** Lets the next step ask. The card of a change shows what its file holds, so nothing that could
   * change the file runs then, and a change is over before another step asks. */
  #next(): void {
    if (this.#isAsking) return;
    const running = [...this.#running.values()];
    const next = this.#waiting
      .values()
      .find(({ changes }) => !running.some((isChange) => isChange || changes));
    if (next === undefined) return;
    this.#waiting.delete(next);
    this.#isAsking = true;
    next.goes();
  }

  /** A step has a yes. Nothing waits for a script, as it asks for each step, and Pi runs only some
   * of them at once. */
  allowed({ call, changes, isScript = false }: Allowed): void {
    // An agent can give a step the id of one that is over.
    this.#calls.delete(call);
    if (!isScript) this.#running.set(call, changes);
  }

  ended(call: string): void {
    this.#running.delete(call);
    this.#over(call).abort();
    // A step is named after the tool that takes it, as `call/1`.
    for (const [inside, over] of this.#calls) if (inside.startsWith(`${call}/`)) over.abort();
    this.#next();
  }

  /** Waits for the step's turn to ask, or until `until` aborts. */
  #turnOf(changes: boolean, until: AbortSignal): Promise<boolean> {
    return new Promise((done) => {
      const step = { changes, goes: () => done(true) };
      const leaves = () => {
        this.#waiting.delete(step);
        done(false);
      };
      if (until.aborted) return leaves();
      until.addEventListener("abort", leaves, { once: true });
      this.#waiting.add(step);
      this.#next();
    });
  }

  /** What Pi hears for a step, which `ask` asks the person about until its signal aborts. */
  async alone(
    step: ScriptStep,
    gone: AbortSignal,
    ask: (until: AbortSignal) => Promise<string>,
  ): Promise<string> {
    const { call, script, changes } = step;
    // A tool that takes steps of its own asks for each, so nothing has to wait for the tool.
    this.#running.delete(script);
    // A step can have the id of one that is over.
    this.#calls.delete(call);
    const overs = [script, call].map((one) => this.#over(one).signal);
    const until = AbortSignal.any([gone, ...overs]);
    if (!(await this.#turnOf(changes, until))) return NO;
    try {
      const said = await ask(until);
      if (said === YES && !until.aborted) this.allowed(step);
      return said;
    } finally {
      this.#isAsking = false;
      this.#next();
    }
  }
}
