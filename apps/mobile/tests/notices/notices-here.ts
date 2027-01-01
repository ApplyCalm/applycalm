// A phone whose person wants notifications while the app is closed, with the real connection to its
// computer and a stand-in of ApplyCalm's own server. The test plays the phone's system.
import { randomBytes } from "node:crypto";
import { type Computer, FIRST_CALLS } from "@applycalm/core/phone-link/messages";
import { StandInServer } from "../../../../packages/server-contract/tests/stand-in.ts";
import { NoticesWay } from "@applycalm/core/phone-link/notices";
import { Redacted, Schema } from "effect";
import { LockScreen } from "../../src/lock-screen/lock-screen.ts";
import { type Asking, Notices, type NoticesShown } from "../../src/notices/notices.ts";
import type { PlaceParts } from "../../src/notices/server-place.ts";
import { serverAt } from "../../src/notices/server.ts";
import type { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import {
  connection,
  type Here,
  here,
  NAME,
  phoneWith,
} from "../../../../packages/core/tests/phone-side/phone-here.ts";
import { TestBox } from "../../../../packages/core/tests/phone-side/test-box.ts";
import { type Guest, until } from "../../../../packages/core/tests/phone-side/test-computer.ts";
import { answers } from "../finds/look-here.ts";
import { TestPhone } from "../lock-screen/test-phone.ts";
import { textsIn } from "../lock-screen/texts-in.ts";

export const wayIn = Schema.decodeUnknownSync(NoticesWay);

export const TOKEN = "ab".repeat(32);
/** What Google gives an app, which has capital letters and marks too. */
export const GOOGLE_TOKEN = "fK3c_9-Qd:APA91bHun4MxP5egoKMwt2KZFBaFUH-1RYqx";
/** What Android's settings call the notifications. */
export const NAMED = "طلبات تحتاج إليك";
export const ANDROID: PlaceParts["kind"] = { system: "android" };
const IPHONE: PlaceParts["kind"] = { system: "ios", sandbox: true };
const CALLS = [...FIRST_CALLS, "setNotices"];

/** The phone's system, which asks the person and gives the app's address at Apple or Google. */
export class TestSystem {
  allowed = true;
  /** Undefined for a phone without internet, whose system then gives no answer at all. */
  token: string | undefined = TOKEN;
  /** A phone without Google's services gets no address. */
  noGoogle = false;
  /** Its answer about notifications fails. */
  broken = false;
  /** Each time the app asked whether it may show notifications. */
  readonly asked: Asking[] = [];
  /** How many times the notifications of this app were taken away. */
  cleared = 0;

  readonly allows = async (asking: Asking) => {
    this.asked.push(asking);
    if (this.broken) throw new Error("The phone's system failed");
    return this.allowed;
  };
  readonly address = (): Promise<{ at: string } | "noGoogle"> => {
    if (this.noGoogle) return Promise.resolve("noGoogle");
    return this.token === undefined
      ? new Promise(() => undefined)
      : Promise.resolve({ at: this.token });
  };
  readonly clears = async () => {
    this.cleared += 1;
  };
}

export class NoticesHere {
  readonly at: Here;
  readonly server: StandInServer;
  readonly system = new TestSystem();
  /** The phone's own lock screen. */
  readonly screen = new TestPhone();
  /** What the phone's safe holds of it. */
  readonly box = new TestBox();
  /** What each call to the server waits for, and how many there were. */
  slow: Promise<void> = Promise.resolve();
  calls = 0;
  /** The computer the person said yes to, as the app's settings keep it. */
  yes: string | null = null;
  readonly kind: PlaceParts["kind"];
  link: PhoneLink;
  notices: Notices;

  constructor(at: Here, server: StandInServer, kind = IPHONE) {
    this.at = at;
    this.kind = kind;
    if (kind.system === "android") this.system.token = GOOGLE_TOKEN;
    this.link = at.link;
    this.server = server;
    this.notices = this.#made();
  }

  #made(): Notices {
    const { at, link, server, system, box, screen } = this;
    const lockScreen = new LockScreen({ link, clock: at.clock, phone: screen, now: Date.now });
    lockScreen.speaks("ar", textsIn("ar"));
    lockScreen.wanted(true);
    const asked = serverAt({
      address: "https://server.example.com",
      version: "1.0.0",
      fetch: async (input, init) => {
        this.calls += 1;
        await this.slow;
        return server.fetch(input, init);
      },
    });
    const notices = new Notices({
      link,
      clock: at.clock,
      box,
      system,
      lockScreen: this.kind.system === "ios" ? lockScreen : undefined,
      server: async () => asked,
      newKey: () => Redacted.make(randomBytes(32).toString("base64url")),
      now: Date.now,
      kind: this.kind,
    });
    notices.speaks("ar", NAMED);
    return notices;
  }

  /** The person turns the switch, which holds for the computer the phone has now. */
  readonly wants = (yes: boolean): void => {
    this.yes = yes ? (this.link.computer() ?? null) : null;
    this.notices.wanted(this.yes);
  };

  /** The app starts anew, with what its safe and its settings hold. */
  async restarts(): Promise<void> {
    this.link.back();
    this.link = phoneWith(this.at.box, this.at.clock);
    this.notices = this.#made();
    this.notices.wanted(this.yes);
    await this.link.start();
  }

  /** Waits until the screen would say `wanted`. */
  readonly says = (wanted: NoticesShown) => until(() => this.notices.shown() === wanted);

  /** What the server knows of the one phone it has. */
  phone() {
    const [[id, kept] = [undefined, undefined]] = this.server.phones;
    return { id, ...kept };
  }
}

/** What the server knows of the lock screen of an iPhone. */
export function lockScreenOf(now: NoticesHere) {
  const { state } = now.phone();
  return state?.system === "ios" ? state.lockScreen : undefined;
}

export const allowsCalls = (guest: Guest, computer: Computer, calls: readonly string[] = CALLS) =>
  guest.end.allow({ ...computer, calls });

/** A phone with a computer that carries out `calls`. */
export async function pairs({ link, computer }: Here, calls = CALLS): Promise<Guest> {
  const before = computer.guests.length;
  link.pair(computer.invite(), NAME);
  const guest = await computer.guest(before + 1);
  await until(() => guest.heard.length > 0);
  await allowsCalls(guest, computer.place, calls);
  await connection(link, "open");
  return guest;
}

/** The computer answers the call that the app made as the `count`th. */
export async function connects({ at, link }: NoticesHere, count: number): Promise<Guest> {
  const guest = await at.computer.guest(count);
  await allowsCalls(guest, at.computer.place);
  await connection(link, "open");
  return guest;
}

/** The app comes back to the front, and its computer answers. */
export function returns(now: NoticesHere): Promise<Guest> {
  const { at, link } = now;
  link.back();
  link.front();
  return connects(now, at.computer.guests.length + 1);
}

/** The computer takes the way to the phone, as the `count`th call it hears of this. */
export const takes = (guest: Guest, reached = true, count = 1) =>
  answers(guest, ["setNotices", count], { reached });

/** Runs `body` with a paired phone whose person has not chosen yet. */
export const noticesHere = (
  body: (now: NoticesHere, guest: Guest) => Promise<void>,
  kind?: PlaceParts["kind"],
) =>
  here(async (at) => {
    const guest = await pairs(at);
    const now = new NoticesHere(at, new StandInServer(), kind);
    try {
      await body(now, guest);
    } finally {
      now.link.back();
    }
  });

/** Runs `body` once notifications are on. */
export const turnedOn = (body: (now: NoticesHere, guest: Guest) => Promise<void>) =>
  noticesHere(async (now, guest) => {
    now.wants(false);
    now.wants(true);
    await takes(guest);
    await now.says("on");
    await body(now, guest);
  });
