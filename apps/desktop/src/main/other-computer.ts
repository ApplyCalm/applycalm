// The other computer whose applications this one opens. This computer is a phone to it: it pairs by
// its code, has a key of its own for it and may ask what a phone may (docs/ARCHITECTURE.md §8).
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import type { FromComputer } from "@applycalm/core/phone-link/messages";
import type { Clock } from "@applycalm/core/phone-side/clock";
import { readCode } from "@applycalm/core/phone-side/code";
import type { SafeBox } from "@applycalm/core/phone-side/kept";
import { type LinkView, PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { writePrivateFile } from "@applycalm/core/private-file";
import type { OtherComputer, PairStart } from "../shared/other-computer.ts";
import { isMissing } from "./file-errors.ts";
import { keptKey } from "./phone-key.ts";

/** It stays outside the workspace, so no exported copy holds the key for the other computer. */
export const OTHER_COMPUTER_FILE = "other-computer.json";

const clock: Clock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  steady: () => performance.now(),
};

/** What this computer keeps of the other one, in the app's `data` folder. */
export function fileBox(data: string): SafeBox {
  const file = join(data, OTHER_COMPUTER_FILE);
  // Written beside its place first, so a crash never leaves half a file there.
  const next = `${file}.next`;
  return {
    read: async () => {
      try {
        return await readFile(file, "utf8");
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    write: async (text) => {
      await writePrivateFile(next, text, { flush: true });
      await rename(next, file);
    },
    remove: async () => {
      await Promise.all([next, file].map((one) => rm(one, { force: true })));
    },
  };
}

/** What the page sees of `view`. */
export function shownView(view: LinkView): OtherComputer {
  if (view.state === "pairing")
    return { state: "pairing", ...(view.digits === undefined ? {} : { digits: view.digits }) };
  if (view.state !== "paired") return view;
  const { connection, host, name, waiting, line, atWork, old } = view;
  return {
    state: "paired",
    connection,
    host,
    old,
    ...(name === undefined ? {} : { name }),
    ...(waiting === undefined ? {} : { waiting }),
    ...(line === undefined ? {} : { line }),
    ...(atWork === undefined ? {} : { atWork }),
  };
}

interface OtherComputerOptions {
  /** The app's `data` folder. */
  readonly data: string;
  /** What this computer calls itself to the other one. */
  readonly name: string;
  readonly changed: () => void;
  readonly heard: (message: FromComputer) => void;
}

export class OtherComputerLink {
  readonly #options: OtherComputerOptions;
  readonly #link: PhoneLink;
  #looking = true;
  /** What the other computer heard of that on this connection. It starts from true on each. */
  #told = true;

  constructor(options: OtherComputerOptions) {
    this.#options = options;
    this.#link = new PhoneLink(
      { crypto: nodeCrypto, digest: async (bytes) => nodeCrypto.sha256(bytes), clock },
      fileBox(options.data),
    );
    this.#link.listen(() => {
      this.#tell();
      options.changed();
    });
    this.#link.onMessage(options.heard);
  }

  readonly view = (): OtherComputer => shownView(this.#link.view());
  readonly ask: PhoneLink["ask"] = (name, input) => this.#link.ask(name, input);
  readonly outdated = (): void => this.#link.outdated();

  /** Reads what this computer kept, and calls the other one. */
  readonly start = (): Promise<void> => this.#link.start();

  async pair(text: string): Promise<PairStart> {
    const invite = readCode(text);
    if (invite === undefined) return "notCode";
    const own = await keptKey(this.#options.data);
    if (own !== undefined && Buffer.from(own.publicKey).equals(invite.key)) return "own";
    this.#link.pair(invite, this.#options.name);
    return "started";
  }

  readonly stopPairing = (): void => this.#link.stopPairing();

  /** The person asks, or the computer woke up. */
  readonly callAgain = async (): Promise<void> => {
    if (this.#link.view().state === "unreadable") await this.#link.start();
    else this.#link.front();
  };

  readonly forget = (): Promise<void> => this.#link.forget();

  /** Whether the person looks at this computer. While they don't, the other one goes on telling
   * their phone what waits for them. */
  looks(now: boolean): void {
    this.#looking = now;
    this.#tell();
  }

  /** The app quits, so nothing calls again. */
  readonly quit = (): void => this.#link.back();

  #tell(): void {
    if (!this.#link.isOpen()) this.#told = true;
    else if (this.#told !== this.#looking && this.#link.carries("setLooking")) {
      this.#told = this.#looking;
      // It comes back without an answer only when the connection is over, and is said again then.
      void this.#link.ask("setLooking", this.#looking);
    }
  }
}
