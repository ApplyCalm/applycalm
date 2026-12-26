// Traces for developers (ARCHITECTURE §9): nothing leaves before an address is saved, Settings says
// first where it goes and what is in it, and a whole application leaves none of its words in what
// was sent. The collector is the test's own, on this computer, and the AI is the scripted one.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts traces
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { parseSettings, type Settings } from "../../src/shared/settings.ts";
import { accepts, type Received, startCollector } from "../collector.ts";
import { startFormServer } from "../forms/server.ts";
import { pidsOnce, plantAgent } from "../stubborn-agent.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { handoff, read, SUMMARY, toFill, turnsIn, type, untilEnded, upload } from "./fill-steps.ts";
import { REASONS, STRENGTH } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const NO_STEPS = `{"resourceSpans":[]}`;

const parts = (page: Page, say: Say) => {
  const section = page.locator("[data-part=traces]");
  const button = (name: string) =>
    section.getByRole("button", { name: say(`settings.traces.${name}`), exact: true });
  return {
    section,
    button,
    field: section.getByRole("textbox", { name: say("settings.traces.address"), exact: true }),
    says: (key: string) => shown(section.getByText(say(`settings.traces.${key}`), { exact: true })),
    connected: () => shown(section.locator("[role=status] .bg-success"), { timeout: STEP_MS }),
    /** Whether the keyboard is on Test, where Save and Discard leave it. */
    onTest: () =>
      shownWhen(page, ({ expected }) => document.activeElement?.textContent === expected, {
        expected: say("settings.traces.test"),
      }),
  };
};
type Parts = ReturnType<typeof parts>;

const savedAddress = (userData: string) =>
  parseSettings(JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"))).traceAddress ??
  "";

/** Before there is an address, the page says what a trace holds and that none is sent. */
async function toldFirst(page: Page, { section, says, field }: Parts): Promise<void> {
  await openSettings(page, "advanced");
  for (const key of ["about", "holds", "never", "where", "off", "none"]) await says(key);
  assert.equal(await field.inputValue(), "");
  assert.equal(await section.getByRole("button", { disabled: true }).count(), 2);
}

/** Test asks the address typed, with an empty trace, and saves nothing. */
async function testsOnly({ field, button, says, connected, onTest }: Parts, address: string) {
  await field.fill("localhost:4318");
  await button("test").click();
  await says("fault");
  await field.fill(address);
  await says("notTested");
  await button("test").click();
  await connected();
  await says("off");
  await button("discard").click();
  await onTest();
  await says("none");
}

const holds = (received: readonly Received[], step: string) =>
  received.some(({ body }) => body.includes(`"${step}"`));

/** With no address a step is not kept, so the collector hears of the next one alone. */
async function offKeepsNone(
  page: Page,
  { field, says }: Parts,
  { address, received, until }: Awaited<ReturnType<typeof startCollector>>,
  signal: AbortSignal,
) {
  const before = received.length;
  await page.evaluate(() => window.applycalm.getProfile());
  await field.fill(address);
  await field.press("Enter");
  await says("on");
  await page.evaluate(() => window.applycalm.listSearches());
  await until((all) => holds(all.slice(before), "page.searches:list"), signal);
  assert.equal(holds(received.slice(before), "page.profile:get"), false);
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, traces go nowhere before an address is saved, then there, and stop when it goes`,
    LIMIT,
    async (t) => {
      const say = messagesOf(language);
      const collector = await startCollector();
      t.after(collector.close);
      const { address, received } = collector;
      const userData = freshFolder(`traces-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        const { page } = app;
        const traces = parts(page, say);
        await toldFirst(page, traces);
        await testsOnly(traces, address);
        assert.deepEqual(
          received.map(({ method, body }) => [method, body]),
          [["POST", NO_STEPS]],
        );
        assert.equal(savedAddress(userData), "");
        await traces.field.fill(` ${address} `);
        await traces.field.press("Enter");
        await traces.says("on");
        await shown(traces.section.locator("bdi").getByText(address, { exact: true }));
        await traces.connected();
        assert.equal(savedAddress(userData), address);
        await collector.until(
          (all) => all.some(({ body }) => body.includes('"page.settings:')),
          t.signal,
        );
        await traces.field.fill("");
        await traces.button("save").click();
        await traces.says("off");
        await traces.onTest();
        assert.equal(savedAddress(userData), "");
        await offKeepsNone(page, traces, collector, t.signal);
      } finally {
        await app.close();
      }
    },
  );

void test("an address that could not be saved says so under its section alone", LIMIT, async () => {
  const say = messagesOf("en");
  const userData = freshFolder("traces-failed");
  const app = await startApp(userData, { language: "en", appearance: "light" });
  try {
    const { page } = app;
    const { section, field, button, says } = parts(page, say);
    await openSettings(page, "advanced");
    // A folder where the settings file goes, so the next save cannot replace it.
    rmSync(join(userData, "settings.json"), { force: true });
    mkdirSync(join(userData, "settings.json", "kept"), { recursive: true });
    await field.fill("http://127.0.0.1:9/v1/traces");
    await button("save").click();
    const failed = say("settings.saveFailed");
    await shown(section.getByRole("alert").getByText(failed));
    assert.equal(
      await page.getByText(failed, { exact: true }).filter({ visible: true }).count(),
      1,
    );
    await says("off");
    assert.equal(await field.inputValue(), "http://127.0.0.1:9/v1/traces");
  } finally {
    await app.close();
  }
});

void test(
  "coming back to the page says that it tests again, until the answer",
  LIMIT,
  async (t) => {
    const held: ServerResponse[] = [];
    let slow = false;
    const collector = await startCollector((response) => {
      if (slow) held.push(response);
      else accepts(response);
    });
    t.after(collector.close);
    const settings = {
      language: "en",
      appearance: "light",
      traceAddress: collector.address,
    } as const;
    const app = await startApp(freshFolder("traces-again"), settings);
    try {
      const { page } = app;
      const { says, connected } = parts(page, messagesOf("en"));
      await openSettings(page, "advanced");
      await connected();
      await openSettings(page, "general");
      slow = true;
      await openSettings(page, "advanced");
      await says("testing");
      slow = false;
      for (const response of held) accepts(response);
      await connected();
    } finally {
      await app.close();
    }
  },
);

/** Presses Save, types `next` and presses Test, before Save can have its answer. */
async function testAsItSaves(
  section: Element,
  {
    save,
    test: tests,
    next,
  }: { readonly save: string; readonly test: string; readonly next: string },
): Promise<void> {
  const field = section.querySelector("input");
  if (field === null) throw new Error("The section has no field");
  const press = async (name: string) => {
    const buttons = [...section.querySelectorAll("button")];
    const button = buttons.find(({ textContent }) => textContent === name);
    if (button === undefined) throw new Error(`No button ${name}`);
    button.click();
    // React draws what a press changed as this step ends. An answer of the app comes later.
    await Promise.resolve();
  };
  await press(save);
  // The setter of every input, past the one React put on this field, so React hears a change.
  Reflect.set(HTMLInputElement.prototype, "value", next, field);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await Promise.resolve();
  await press(tests);
}

void test("a Test pressed after Save is the one that counts", LIMIT, async (t) => {
  const say = messagesOf("en");
  const [saved, tested] = [await startCollector(), await startCollector()];
  t.after(saved.close);
  t.after(tested.close);
  const app = await startApp(freshFolder("traces-newest"), { language: "en", appearance: "light" });
  try {
    const { page } = app;
    const { section, field, says, connected } = parts(page, say);
    await openSettings(page, "advanced");
    await field.fill(saved.address);
    await section.evaluate(testAsItSaves, {
      save: say("settings.traces.save"),
      test: say("settings.traces.test"),
      next: tested.address,
    });
    await says("on");
    await connected();
    // Save itself began with no address, so it is no step. This one is.
    await page.evaluate(() => window.applycalm.getSettings());
    // Traces come seconds after the save, so a test of its own would have come by now.
    await saved.until((all) => holds(all, "page.settings:get"), t.signal);
    await connected();
    assert.equal(await field.inputValue(), tested.address);
    assert.equal(saved.received.filter(({ body }) => body === NO_STEPS).length, 0);
    assert.deepEqual(
      tested.received.map(({ body }) => body),
      [NO_STEPS],
    );
  } finally {
    await app.close();
  }
});

/** The word that stands in every text of the made-up application, in any letter case. */
const MARK = "qorvex";
const FORM = forms.pageUrl("greenhouse");
const SAID = `I filled the form for ${MARK}. Read it, then submit.`;
const FILL = {
  calls: [
    read,
    type("First name *", `Rana ${MARK}`),
    type("Phone", `+44 20 ${MARK}`),
    upload("Resume/CV *", `${MARK}.pdf`),
    upload("Resume/CV *", "resume.pdf"),
    handoff("ready_to_submit", SAID),
  ],
};

/** The scripted turns, with the mark in each text the agent says, reads out of a CV or types. */
const markedTurns = () => {
  const texts = [
    ...Object.values(JOB).filter((text) => text !== JOB.language),
    "Rana Example",
    "rana@example.com",
    "Lumen Atlas",
    "Frontend engineer",
    "TypeScript",
    "Built the map renderer couriers use in 12 cities.",
    "Orchard Lane's careers page frames this form.",
    SUMMARY,
    STRENGTH,
    ...REASONS,
  ];
  return texts.reduce(
    (turns, text) => turns.replaceAll(`"${text}"`, `"${text}${MARK}"`),
    JSON.stringify({ turns: turnsIn("en", FORM, [FILL]) }),
  );
};

/** Settings whose own texts hold the mark too. */
const markedSettings = (traceAddress: string): Settings => ({
  language: "en",
  appearance: "light",
  traceAddress,
  tools: {
    claude: {
      path: `/opt/${MARK}/claude`,
      args: `--model ${MARK}`,
      variables: [{ name: "QORVEX_KEY", sensitive: false, value: `sk-${MARK}` }],
    },
  },
});

/** All that was sent, but for the address the person typed, which each request names. */
const sentWords = (received: readonly Received[]) =>
  received
    .map(({ headers, body }) => `${JSON.stringify({ ...headers, host: "" })}\n${body}`)
    .join("\n");

const NAMES = /"name":"([^"]*)"/gu;
const VALUES = /"stringValue":"([^"]*)"/gu;
const found = (sent: string, pattern: RegExp) =>
  new Set([...sent.matchAll(pattern)].map(([, word = ""]) => word));

/** A save that fails, with an error that names the data folder, whose own name holds the mark. */
async function failsToSave(page: Page, userData: string): Promise<void> {
  rmSync(join(userData, "settings.json"), { force: true });
  mkdirSync(join(userData, "settings.json", "kept"), { recursive: true });
  const failure = await page.evaluate(() =>
    window.applycalm.changeSettings({ language: "en" }).then(
      () => "saved",
      (error: unknown) => String(error),
    ),
  );
  assert.ok(failure.includes(MARK), failure);
}

void test("a whole application leaves none of its words in what was sent", LIMIT, async (t) => {
  const say = messagesOf("en");
  const collector = await startCollector();
  t.after(collector.close);
  const userData = freshFolder(`traces-${MARK}`);
  writeFileSync(fakeHarnessFile(userData), `${markedTurns()}\n`);
  const app = await startApp(userData, markedSettings(`${collector.address}?key=${MARK}`));
  try {
    const { page } = app;
    await toFill(page, say, FORM);
    await shown(page.getByText(SAID), { timeout: STEP_MS });
    await untilEnded(page, "ended");
    await failsToSave(page, userData);
    // The words were there to leak: the page shows them, and the calls below went out.
    await shown(page.getByText(`${JOB.company}${MARK}`).first());
    const steps = [
      "agent.turn",
      "tool.readPage",
      "tool.type",
      "tool.attach",
      "tool.keepJob",
      "page.job:start",
      "page.job:get",
    ];
    await collector.until((received) => {
      const names = found(sentWords(received), NAMES);
      return steps.every((name) => names.has(name)) && sentWords(received).includes("error.type");
    }, t.signal);
    const sent = sentWords(collector.received);
    const { host } = new URL(FORM);
    for (const secret of [MARK, host, "127.0.0.1", "orchard", "rana", "greenhouse", userData])
      assert.equal(sent.toLowerCase().includes(secret.toLowerCase()), false, secret);
    // No text has a place in a trace: each name and value is one word of the program's own.
    for (const word of [...found(sent, NAMES), ...found(sent, VALUES)])
      assert.match(word, /^[a-z\d]+(?:[.:-][a-z\d]+)*$/iu);
  } finally {
    await app.close();
  }
});

void test(
  "a collector that never answers holds up neither the work nor the quit",
  LIMIT,
  async (t) => {
    const say = messagesOf("en");
    const silent = await startCollector(() => undefined);
    t.after(silent.close);
    const userData = freshFolder("traces-silent");
    writeFileSync(fakeHarnessFile(userData), `${markedTurns()}\n`);
    const app = await startApp(userData, markedSettings(silent.address));
    try {
      await toFill(app.page, say, FORM);
      await untilEnded(app.page, "ended");
      await silent.until((received) => received.length > 0, t.signal);
    } finally {
      await app.close();
    }
  },
);

void test("a quit sends nothing, however long a turn takes to stop", LIMIT, async (t) => {
  const say = messagesOf("en");
  const { address, received, until, close } = await startCollector();
  t.after(close);
  const folder = join(freshFolder("traces-quit-agent"), "pids");
  mkdirSync(folder);
  const calls = firstTurnCalls(FORM).slice(0, 3);
  const turn = { calls, waits: true, program: plantAgent(folder, process.execPath) };
  const userData = freshFolder("traces-quit");
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: [turn] })}\n`);
  const app = await startApp(userData, {
    language: "en",
    appearance: "light",
    traceAddress: address,
  });
  try {
    const { page } = app;
    await send(page, say, forms.pageUrl("employer"));
    await pidsOnce(folder, t.signal);
    const heard = received.length;
    await page.evaluate(() => window.applycalm.getProfile());
    // The next request is five seconds after this one: past the start of the quit, before its end.
    await until((all) => all.length > heard, t.signal);
    const before = received.length;
    await page.getByRole("button", { name: say("composer.stop"), exact: true }).click();
    await page.evaluate(() => {
      void window.applycalm.getProfile();
      setTimeout(() => window.close(), 0);
    });
    await app.quits();
    assert.deepEqual(received.slice(before), []);
  } finally {
    // Its programs end once their folder is gone.
    rmSync(folder, { recursive: true, force: true });
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
