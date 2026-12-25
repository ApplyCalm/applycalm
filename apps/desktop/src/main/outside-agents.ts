// Outside agents: whether agents of this computer may suggest jobs to ApplyCalm, where, with which
// key, and what Settings shows of it (docs/ARCHITECTURE.md §3.7). It is off until the person turns
// it on, and nothing listens until then.
import { randomInt } from "node:crypto";
import { type OutsideServer, serveOutside } from "@applycalm/harness-bridge/tools/outside-server";
import { Redacted } from "effect";
import type {
  AnswerOutside,
  OutsideAgentsView,
  OutsideAnswered,
  OutsideJob,
} from "../shared/outside-agents.ts";
import type { Settings } from "../shared/settings.ts";
import { oneAtATime } from "./one-at-a-time.ts";
import { type BookOptions, HourOfCards, OutsideBook } from "./outside-book.ts";
import { forgetIn, keepIn, keptIn, newKept, type OutsideKept } from "./outside-file.ts";
import type { SettingsKeeper } from "./settings-store.ts";

/** Below the ports systems give out by themselves, so another program rarely takes one. */
const [FIRST_PORT, LAST_PORT] = [20_000, 32_000];
const PORTS_TRIED = 20;
/** How long a proposal waits for the person. Codex gives a call 60 seconds. */
const HOLD_MS = 45_000;

type Saved = NonNullable<Settings["outsideAgents"]>;

export interface OutsideOptions extends Pick<BookOptions, "workspace" | "added" | "failed"> {
  /** The app's data folder, which holds the key. */
  readonly data: string;
  readonly settings: Pick<SettingsKeeper, "current" | "edit">;
  /** Hears that what Settings shows may be another. */
  readonly changed: () => void;
  /** Hears of the job that waits for the person from now on, or that none does. */
  readonly waits: (job: OutsideJob | undefined) => void;
  readonly holdMs?: number;
  readonly now?: () => number;
}

/** What listens now: the address and the jobs suggested there. */
interface Listening {
  readonly server: OutsideServer;
  readonly book: OutsideBook;
}

export class OutsideAgents {
  readonly #options: OutsideOptions;
  readonly #turns = oneAtATime();
  readonly #saves = oneAtATime();
  readonly #hour = new HourOfCards();
  #cards = 0;
  #listening: Listening | undefined;
  /** What the person chose last, also where the settings could not take it. */
  #chosen = false;
  /** Why nothing listens. */
  #state: "off" | "offNotSaved" | "portTaken" | "failed" = "off";
  /** A key that was to be forgotten is still on the disk. Nothing listens with it. */
  #owed = false;

  constructor(options: OutsideOptions) {
    this.#options = options;
  }

  /** Listens again as the app starts, when the person had it on. */
  async start(): Promise<void> {
    this.#chosen = this.#saved().on;
    if (this.#chosen) await this.#turns.inTurn(() => this.#begin());
  }

  turn(on: boolean): Promise<void> {
    return this.#turns.inTurn(async () => {
      if (!on) return this.#turnOff();
      if (this.#listening !== undefined) return;
      if (this.#owed) {
        await this.#forget();
        // Said now, as the settings can still refuse the On.
        this.#options.changed();
      }
      // After an Off that could not be saved, the file says On already.
      if (!this.#saved().on) await this.#save({ ...this.#saved(), on });
      this.#chosen = on;
      await this.#begin();
    });
  }

  /**
   * Leaves a port another program holds. The key is a new one too, as an agent may have sent that
   * program the old one.
   */
  otherPort(): Promise<void> {
    return this.#turns.inTurn(async () => {
      // A second press finds that the first one moved it.
      if (this.view().state !== "portTaken") return;
      await this.#forget();
      await this.#begin({ otherPort: true });
    });
  }

  /** A new key. What listened with the old one is cut off, and the old one gone, before it is made. */
  revoke(): Promise<void> {
    return this.#turns.inTurn(async () => {
      await this.#stop();
      await this.#forget();
      if (this.#chosen) await this.#begin();
      else this.#options.changed();
    });
  }

  view(): OutsideAgentsView {
    if (this.#listening === undefined) {
      if (!this.#owed) return { state: this.#state };
      const owed = { state: "revokeNotSaved", chosen: this.#chosen } as const;
      return this.#state === "offNotSaved" ? { ...owed, offNotSaved: true } : owed;
    }
    const { server, book } = this.#listening;
    return { state: "on", address: server.url, key: Redacted.value(book.key) };
  }

  get job(): OutsideJob | undefined {
    return this.#listening?.book.job;
  }

  async answer(given: AnswerOutside): Promise<OutsideAnswered> {
    return this.#listening?.book.answer(given) ?? { ended: "gone" };
  }

  async quit(): Promise<void> {
    await this.#turns.inTurn(async () => {
      await this.#stop();
      if (this.#owed) await this.#forget().catch(this.#options.failed);
    });
    await this.#saves.idle();
  }

  #saved(): Saved {
    return this.#options.settings.current().outsideAgents ?? { on: false };
  }

  async #save(outsideAgents: Saved): Promise<void> {
    await this.#options.settings.edit((current) => ({ ...current, outsideAgents }));
  }

  /** The settings of an Off that failed still say On, and the next start listens again. */
  async #turnOff(): Promise<void> {
    await this.#stop();
    this.#chosen = false;
    this.#state = "off";
    if (this.#owed) await this.#forget().catch(this.#options.failed);
    try {
      if (this.#saved().on) await this.#save({ ...this.#saved(), on: false });
    } catch (error) {
      this.#state = "offNotSaved";
      throw error;
    } finally {
      this.#options.changed();
    }
  }

  async #begin({ otherPort = false } = {}): Promise<void> {
    try {
      // One server at most: a second one would go on with its key, out of Off's and Revoke's reach.
      await this.#stop();
      await this.#saves.idle();
      const kept = (await keptIn(this.#options.data)) ?? newKept();
      // Kept before it is shown, as the person gives it to an agent that keeps it too.
      await this.#keep(kept);
      const book = this.#newBook(kept);
      const server = await this.#listen(book, otherPort);
      if (server === "taken") this.#state = "portTaken";
      else {
        this.#state = "off";
        this.#listening = { server, book };
      }
    } catch (error) {
      this.#state = "failed";
      this.#options.failed(error);
    } finally {
      this.#options.changed();
    }
  }

  /**
   * Deletes the key and what was suggested with it. No other key is read or shown before this
   * worked, so the old one never comes back while the app runs.
   */
  async #forget(): Promise<void> {
    this.#owed = true;
    try {
      await this.#saves.idle();
      await forgetIn(this.#options.data);
      this.#owed = false;
    } catch (error) {
      this.#options.changed();
      throw error;
    }
  }

  async #listen(book: OutsideBook, otherPort: boolean): Promise<OutsideServer | "taken"> {
    const { failed } = this.#options;
    const calls = { propose: book.propose, stateOf: book.stateOf, failed };
    const on = (port: number) => serveOutside({ port, token: book.key, calls });
    const kept = this.#saved().port;
    if (kept !== undefined && !otherPort) return on(kept);
    for (let tried = 0; tried < PORTS_TRIED; tried += 1) {
      const port = randomInt(FIRST_PORT, LAST_PORT);
      const server = await on(port);
      if (server === "taken") continue;
      try {
        await this.#save({ on: true, port });
      } catch (error) {
        await server.stop();
        throw error;
      }
      return server;
    }
    throw new Error("Every port tried for outside agents is taken.");
  }

  async #stop(): Promise<void> {
    const listening = this.#listening;
    this.#listening = undefined;
    if (listening === undefined) return;
    const closed = listening.book.close();
    await listening.server.stop();
    await closed;
  }

  #newBook(kept: OutsideKept): OutsideBook {
    const { workspace, added, failed, now = Date.now, holdMs = HOLD_MS } = this.#options;
    return new OutsideBook(kept, {
      workspace,
      added,
      failed,
      now,
      holdMs,
      hour: this.#hour,
      nextCard: () => (this.#cards += 1),
      save: (next) => this.#keep(next),
      turned: () => this.#options.waits(this.job),
    });
  }

  #keep(kept: OutsideKept): Promise<void> {
    return this.#saves.inTurn(() => keepIn(this.#options.data, kept));
  }
}
