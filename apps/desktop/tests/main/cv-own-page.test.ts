// Which pages about the person ApplyCalm reads for their CV, and after which yes (ARCHITECTURE §7,
// step 1). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { keepOffSites } from "@applycalm/browser-engine/guard/managed";
import { test } from "node:test";
import { type OwnPage, readsOwn, whose } from "../../src/main/cv-own-page.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import type { ReadPart } from "../../src/shared/cv-build.ts";
import type { Settings } from "../../src/shared/settings.ts";

const RANA = "https://people.example.com/in/rana-example/";
const MORE = "https://people.example.com/in/rana-example/details/experience/";
const OMAR = "https://people.example.com/in/omar-example/";
const SETTINGS: Settings = { language: "en", appearance: "system" };
const TO = { provider: "codex", model: null } as const;

interface Scene {
  readonly page?: Partial<OwnPage> | undefined;
  readonly yes?: ReadPart["agreed"];
  /** The pages read for this CV already. */
  readonly had?: readonly string[];
}

const agent = () => runAgent("/nowhere", SETTINGS, undefined);

/** Presses Read this page on the page of `scene`, and tells whether its text was read. */
async function press({ page = {}, yes = null, had = [] }: Scene) {
  let read = 0;
  const address = page.address ?? RANA;
  const shown: OwnPage = {
    address,
    title: "Rana Example",
    agentAtWork: false,
    asksSignIn: () => Promise.resolve(false),
    read: () => {
      read += 1;
      return Promise.resolve({ address, title: "Rana Example", text: "Work", cut: false });
    },
    ...page,
  };
  const agreed = new Set(had.map(whose));
  const came = await readsOwn(
    { page: () => shown, agent, agreed: (one) => agreed.has(one) },
    { agreed: yes },
  );
  return { came, read };
}

void test("no text of the page is kept or sent before the person says that it is theirs", async () => {
  const { came, read } = await press({});
  assert.deepEqual(came, {
    kind: "ask",
    site: "people.example.com",
    title: "Rana Example",
    address: RANA,
  });
  assert.equal(read, 0);
  assert.equal((await press({ yes: { address: RANA, to: TO } })).came.kind, "read");
});

void test("the yes holds for more of that person's page, and never for another person's", async () => {
  assert.equal((await press({ page: { address: MORE }, had: [RANA] })).came.kind, "read");
  const other = await press({ page: { address: OMAR }, had: [RANA] });
  assert.deepEqual([other.came.kind, other.read], ["ask", 0]);
  // A yes to the card of one page is none for the page the browser went on to.
  const moved = await press({ page: { address: OMAR }, yes: { address: RANA, to: TO } });
  assert.deepEqual([moved.came.kind, moved.read], ["ask", 0]);
});

void test("messages, network, account and sign-in pages are refused, also after a yes", async () => {
  for (const path of ["/messaging/", "/mynetwork/", "/settings", "/in/rana-example/connections"]) {
    const address = `https://people.example.com${path}`;
    const { came, read } = await press({
      page: { address },
      yes: { address, to: TO },
      had: [RANA],
    });
    assert.deepEqual([came, read], [{ kind: "refused", why: "private" }, 0], path);
  }
  const signIn = await press({ page: { asksSignIn: () => Promise.resolve(true) } });
  assert.deepEqual(signIn.came, { kind: "refused", why: "signIn" });
});

/** Why a press read nothing. */
async function why(scene: Scene) {
  const { came } = await press(scene);
  return came.kind === "refused" ? came.why : came.kind;
}

void test("a page an agent works in, no page and a card of another AI are refused", async () => {
  assert.equal(await why({ page: { agentAtWork: true } }), "agentAtWork");
  assert.equal(await why({ page: { address: "about:blank" } }), "noPage");
  const to = { provider: "claude", model: "claude/opus" } as const;
  assert.equal(await why({ yes: { address: RANA, to } }), "agentChanged");
});

void test("a page that moved on to another person's as it was read gives nothing", async () => {
  const moved = { address: OMAR, title: "Omar Example", text: "Work", cut: false };
  const { came } = await press({ page: { read: () => Promise.resolve(moved) }, had: [RANA] });
  assert.deepEqual(came, { kind: "refused", why: "unreadable" });
});

const at = (rest: string) => `https://people.example.com${rest}`;

void test("an address that names no person in its path is asked about again for each page", async () => {
  for (const [mine, other] of [
    ["/rana", "/omar"],
    ["/profile?id=12", "/profile?id=13"],
    ["/profile/view?id=12", "/profile/view?id=13"],
    ["/#/people/rana", "/#/people/omar"],
    ["/in/rana-example/?of=1", "/in/rana-example/?of=2"],
  ] as const) {
    const again = await press({ page: { address: at(mine) }, had: [at(mine)] });
    assert.equal(again.came.kind, "read", mine);
    const next = await press({ page: { address: at(other) }, had: [at(mine)] });
    assert.deepEqual([next.came.kind, next.read], ["ask", 0], other);
  }
});

void test("a page with no address any more once it was read could not be read", async () => {
  for (const address of ["", "about:blank"]) {
    const gone = { address, title: "", text: "Work", cut: false };
    const { came } = await press({ page: { read: () => Promise.resolve(gone) }, had: [RANA] });
    assert.deepEqual(came, { kind: "refused", why: "unreadable" });
  }
});

void test("a yes to a page is none for the same address with no lock", async () => {
  const plain = RANA.replace("https:", "http:");
  const { came, read } = await press({ page: { address: plain }, had: [RANA] });
  assert.deepEqual([came.kind, read], ["ask", 0]);
});

void test("a page on a site an organisation keeps the agent off is refused, also after a yes", async (t) => {
  t.after(() => keepOffSites([]));
  keepOffSites(["people.example.com"]);
  const { came, read } = await press({ yes: { address: RANA, to: TO }, had: [RANA] });
  assert.deepEqual([came, read], [{ kind: "refused", why: "keptOff" }, 0]);
});
