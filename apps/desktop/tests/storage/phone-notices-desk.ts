// A desk with what the computer sends to phones whose app is closed: a real workspace, a server of
// the contract that keeps what it passed on, and a clock the test moves.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { addApplication } from "@applycalm/core/applications";
import { pairPhone } from "@applycalm/core/paired-devices";
import type { NoticesWay } from "@applycalm/core/phone-link/notices";
import { askSite, proposeRoute, startRun } from "@applycalm/core/runs";
import { askServer, type ServerAt } from "@applycalm/server-contract/client";
import type { PhoneState } from "@applycalm/server-contract/sent";
import { Effect, Redacted } from "effect";
import { StandInServer } from "../../../../packages/server-contract/tests/stand-in.ts";
import { phoneAsker } from "../../src/main/asker.ts";
import { startMainI18n } from "../../src/main/main-i18n.ts";
import { PhoneNotices } from "../../src/main/phone-notices.ts";
import { passerOn } from "../../src/main/server-notices.ts";
import { waitsNow } from "../../src/main/waits-now.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

const root = testFolder("phone-notices");
export const HOST = "apply.orchard-lane.example";

interface Wait {
  readonly run: () => void;
  readonly ms: number;
}

export type Desk = Awaited<ReturnType<typeof deskOn>>;

/** What the test plays and what it counts. */
interface State {
  /** How many times the computer called the server. */
  calls: number;
  phonesOn: boolean;
  /** The person is at the computer, or has the phone's app open. */
  sees: boolean;
  readonly waiting: Wait[];
  readonly failures: unknown[];
  pageTold: number;
  /** What the server's answers wait for, from the moment they are asked for. */
  slow: Promise<void>;
}

/** As the app starts. */
const atFirst = (): State => ({
  calls: 0,
  phonesOn: true,
  sees: false,
  waiting: [],
  failures: [],
  pageTold: 0,
  slow: Promise.resolve(),
});

function lockedAtFirst(opened: Workspace, times: number): Workspace {
  let refused = 0;
  return (asks) => {
    if (refused === times) return opened(asks);
    refused += 1;
    return Promise.reject(new Error("The database is locked."));
  };
}

/** One start of the app on the folder `data`, with the phones that `server` knows. Its database is
 * locked for the first `locked` questions. */
export async function deskOn(
  server = new StandInServer(),
  data = mkdtempSync(join(root, "data-")),
  locked = 0,
) {
  const workspace = lockedAtFirst(openWorkspace(join(data, "workspace")), locked);
  const state = atFirst();
  const at: ServerAt = {
    address: "https://server.example",
    version: "0.0.1",
    fetch: async (input, init) => {
      const { slow } = state;
      state.calls += 1;
      const answer = await server.fetch(input, init);
      await slow;
      return answer;
    },
  };
  const waits = waitsNow({
    workspace,
    busy: () => false,
    page: () => undefined,
    later: () => undefined,
    changed: () => undefined,
  });
  const notices: PhoneNotices = new PhoneNotices({
    data,
    workspace,
    waits,
    passOn: passerOn(at),
    text: await startMainI18n("en"),
    phonesOn: () => state.phonesOn,
    sees: () => state.sees,
    after: (run, ms) => state.waiting.push({ run, ms }),
    changed: () => {
      state.pageTold += 1;
    },
    failed: (error) => state.failures.push(error),
    later: () => assert.fail("A look failed"),
  });
  await notices.begin();
  /** Lets the shortest wait pass, and gives how long it was. */
  const pass = async () => {
    const next = state.waiting.toSorted((one, other) => one.ms - other.ms)[0];
    assert.ok(next !== undefined, "Nothing waits");
    state.waiting.splice(state.waiting.indexOf(next), 1);
    next.run();
    await notices.idle();
    return next.ms;
  };
  /** Tells of a change of `application`, as telling.ts does, and lets what it sends arrive. */
  const changed = async (application: number) => {
    await notices.changed(application);
    await notices.idle();
  };
  return { data, workspace, waits, server, state, notices, at, pass, changed };
}

type IPhone = Extract<typeof PhoneState.Type, { system: "ios" }>;

/** Pairs a phone, which registers with the server and makes a key for this computer. */
export async function phoneOf({ workspace, server, at }: Desk, name: string, language = "en") {
  const id = await workspace(
    pairPhone({ name, publicKey: crypto.getRandomValues(new Uint8Array(32)) }),
  );
  const computer = Redacted.make(
    Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"),
  );
  const own = await Effect.runPromise(
    askServer(at, undefined, ({ registering }) => registering.register()),
  );
  let change = 0;
  const all = {
    system: "ios",
    sandbox: true,
    notices: "ab".repeat(32),
    lockScreen: null,
    computers: [computer],
  } as const;
  /** Tells the server where Apple reaches the phone now. */
  const says = (now: Pick<Partial<IPhone>, "notices" | "lockScreen"> = {}) => {
    change += 1;
    const payload = { ...all, ...now, change };
    return Effect.runPromise(askServer(at, own.key, ({ phone }) => phone.setPhone({ payload })));
  };
  await says();
  const way: NoticesWay = { phone: own.id, key: computer, language };
  /** Takes back the address for notifications, as a phone does whose person said no. */
  const saysNo = () => says({ notices: null });
  assert.ok(server.phones.has(own.id));
  return { id, way, says, saysNo, asker: phoneAsker(() => true, id) };
}

/** An application whose site card waits on the person. */
export async function asksSite(
  { workspace }: Desk,
  company: string | null,
  roleTitle: string | null,
) {
  const application = await workspace(
    addApplication({
      company,
      roleTitle,
      location: null,
      sourceUrl: "https://orchard-lane.example/jobs/one",
      status: "in_progress",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  const url = `https://${HOST}/one`;
  await workspace(proposeRoute(run, { kind: "employer_site", url, evidence: "The posting." }));
  await workspace(askSite(run, HOST));
  return application;
}

/** The words the server passed on since the last look, without the first notification. */
export const passedOn = ({ server }: Desk) =>
  server.notices.splice(0).map(({ title, body }) => [title, body]);

/** A phone called Rana’s that gets notifications, past its first one. */
export async function withPhone(desk: Desk) {
  const phone = await phoneOf(desk, "Rana’s phone");
  assert.deepEqual(await desk.notices.set(phone.way, phone.asker), { reached: true });
  desk.server.notices.length = 0;
  return phone;
}
