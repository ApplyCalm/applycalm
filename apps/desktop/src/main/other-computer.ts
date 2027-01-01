// The other computer whose applications this one opens. This computer is a phone to it: it pairs by
// its code, has a key of its own for it and may ask what a phone may (docs/ARCHITECTURE.md §8).
import { readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { nodeCrypto } from "@applycalm/core/phone-link/node-crypto";
import type { BrowserState, FromComputer } from "@applycalm/core/phone-link/messages";
import type { Clock } from "@applycalm/core/phone-side/clock";
import { readCode } from "@applycalm/core/phone-side/code";
import type { SafeBox } from "@applycalm/core/phone-side/kept";
import { type LinkView, PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { type AtServer, type Dials, type Meets, socketAt } from "@applycalm/core/phone-side/ways";
import { writePrivateFile } from "@applycalm/core/private-file";
import { WebSocket } from "@effect/platform-node/NodeWS";
import type { ComputerTabs, OtherComputer, PairStart } from "../shared/other-computer.ts";
import { isMissing } from "./file-errors.ts";
import { keptKey } from "./phone-key.ts";
import { FRAME_MAX } from "./phone-listener.ts";

/** It stays outside the workspace, so no exported copy holds the key for the other computer. */
export const OTHER_COMPUTER_FILE = "other-computer.json";

/**
 * The person looks at this computer while its window is in front and the last key or mouse move is
 * at most `idleS` seconds old, which is asked every `everyMs`. Both together are shorter than the
 * minute after which the other computer decides whether to tell the phone (phone-notices.ts).
 */
export const LOOKS = { idleS: 45, everyMs: 10_000 } as const;

/** How a computer that stays connected for days goes about it. It looks for the other one's own
 * address every three minutes while it has it through the server. One that was gone for five minutes
 * it calls every five, until the person is back. */
const MINUTE_MS = 60_000;
const STAYS = { lookMs: 3 * MINUTE_MS, restAfterMs: 5 * MINUTE_MS, restMs: 5 * MINUTE_MS } as const;

const clock: Clock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  steady: () => performance.now(),
};

/** Whatever answers at an address or the server, no message it sends can fill this computer's
 * memory. */
function opens(url: string, headers: Readonly<Record<string, string>> = {}): WebSocket {
  const limits = { maxPayload: FRAME_MAX, perMessageDeflate: false };
  const socket = new WebSocket(url, { ...limits, headers });
  // Its close comes next, and the call goes on from that.
  socket.on("error", () => undefined);
  return socket;
}
const dials: Dials = (url) => opens(url);
const meetsAt =
  (server: AtServer): Meets =>
  (key) => {
    const { url, headers } = socketAt(server, key);
    return opens(url, headers);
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

type Paired = Extract<LinkView, { readonly state: "paired" }>;

/** What the page sees of the way through ApplyCalm's own server. */
const atServer = ({ canMeet, tooOldForServer, throughServer }: Paired) =>
  ({
    server: tooOldForServer ? "tooOld" : canMeet ? "ready" : "notYet",
    ...(throughServer ? { throughServer } : {}),
  }) as const;

/** What the page sees of `view`, on the connection `opened`, in a build that knows the server or
 * not. */
function shownView(view: LinkView, opened: number, knowsServer: boolean): OtherComputer {
  if (view.state === "starting" || view.state === "unreadable") return view;
  const knows = knowsServer ? ({ knowsServer } as const) : {};
  if (view.state === "pairing")
    return {
      state: "pairing",
      ...knows,
      ...(view.digits === undefined ? {} : { digits: view.digits }),
    };
  if (view.state !== "paired") return { ...view, ...knows };
  const { connection, host, name, waiting, line, atWork, old } = view;
  return {
    state: "paired",
    connection,
    opened,
    host,
    old,
    ...(knowsServer ? atServer(view) : {}),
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
  /** ApplyCalm's own server, in a build that knows it. */
  readonly server: AtServer | undefined;
  readonly changed: () => void;
  readonly heard: (message: FromComputer) => void;
}

export class OtherComputerLink {
  readonly #options: OtherComputerOptions;
  readonly #link: PhoneLink;
  #looking = true;
  /** What the other computer heard of that on this connection, which starts from true. It is not
   * known where no yes came back. */
  #told: boolean | undefined = true;
  /** How often it was said, as only the last word counts. */
  #words = 0;
  /** How often pairing was stopped, so that one still checking its code begins no more. */
  #stops = 0;
  #open = false;
  #opened = 0;
  /** What the other computer said last of its tabs on this connection. */
  #tabs: BrowserState | undefined;

  constructor(options: OtherComputerOptions) {
    this.#options = options;
    const { data, server } = options;
    this.#link = new PhoneLink(
      {
        crypto: nodeCrypto,
        digest: async (bytes) => nodeCrypto.sha256(bytes),
        clock,
        dials,
        stays: STAYS,
        meets: server === undefined ? undefined : meetsAt(server),
      },
      fileBox(data),
    );
    this.#link.listen(() => {
      this.#counts();
      this.#tell();
      options.changed();
    });
    this.#link.onMessage((message) => {
      if (message.type === "browserState") this.#tabs = message;
      options.heard(message);
    });
  }

  readonly view = (): OtherComputer =>
    shownView(this.#link.view(), this.#opened, this.#options.server !== undefined);
  /** How often it was connected to the other computer, which the page knows a connection by. */
  readonly opened = (): number => this.#opened;
  readonly tabs = (): ComputerTabs | undefined =>
    this.#tabs && { opened: this.#opened, said: this.#tabs };
  readonly ask: PhoneLink["ask"] = (name, input) => this.#link.ask(name, input);
  readonly tell: PhoneLink["tell"] = (message) => this.#link.tell(message);
  readonly outdated = (): void => this.#link.outdated();

  /** Reads what this computer kept, and calls the other one. */
  readonly start = (): Promise<void> => this.#link.start();

  async pair(text: string): Promise<PairStart> {
    const invite = readCode(text);
    if (invite === undefined) return "notCode";
    const stops = this.#stops;
    const own = await keptKey(this.#options.data);
    if (own !== undefined && Buffer.from(own.publicKey).equals(invite.key)) return "own";
    const { state } = this.#link.view();
    // One it asks already may have allowed this computer, and a second code would undo that.
    const isFree = state === "alone" || state === "pairingFailed";
    if (stops === this.#stops && isFree) this.#link.pair(invite, this.#options.name);
    return "started";
  }

  readonly stopPairing = (): void => {
    this.#stops += 1;
    this.#link.stopPairing();
  };

  /** The person asks, or the computer woke up. While it is connected through the server, this looks
   * for the other one's own address. */
  readonly callAgain = async (): Promise<void> => {
    if (this.#link.view().state === "unreadable") await this.#link.start();
    this.#link.front();
  };

  /** The person is back at the window, and may have updated the other computer meanwhile. A code
   * that failed is theirs to try again. */
  readonly atWindow = (): void => {
    if (this.#link.view().state === "paired") this.#link.front();
  };

  /** The computer goes to sleep. The call could not go on, and would still look open afterwards. */
  readonly sleeps = (): void => this.#link.back();

  readonly forget = (): Promise<void> => this.#link.forget();

  /** Whether the person looks at this computer. While they don't, the other one goes on telling
   * their phone what waits for them. */
  looks(now: boolean): void {
    this.#looking = now;
    this.#tell();
  }

  /** The app quits, so nothing calls again, and no Allow comes for a pairing under way. It ends
   * once the disk holds no key of that pairing. */
  readonly quit = (): Promise<void> => {
    this.stopPairing();
    this.#link.back();
    return this.#link.settled();
  };

  #counts(): void {
    const open = this.#link.isOpen();
    if (open && !this.#open) this.#opened += 1;
    if (!open) this.#tabs = undefined;
    this.#open = open;
  }

  #tell(): void {
    if (!this.#link.isOpen()) this.#told = true;
    else if (this.#told !== this.#looking && this.#link.carries("setLooking")) {
      const ready = this.#link.ready();
      // What holds after a change of connections can be another thing.
      if (ready === undefined) void this.#says(this.#looking);
      else void ready.then(() => this.#tell());
    }
  }

  /** Says whether the person looks. Where no yes comes back, such as for a word that came too late,
   * the next look at the window or word of the other computer says it again. */
  async #says(now: boolean): Promise<void> {
    this.#words += 1;
    const word = this.#words;
    this.#told = now;
    const { state } = await this.#link.ask("setLooking", now);
    if (state !== "done" && word === this.#words && this.#link.isOpen()) this.#told = undefined;
  }
}
