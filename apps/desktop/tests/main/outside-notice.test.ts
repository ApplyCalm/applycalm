// The desktop notification of a job an agent outside ApplyCalm suggests, by the person's choice.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../locales/en/app.json" with { type: "json" };
import { outsideNotice } from "../../src/main/outside-notice.ts";

const JOB = { card: 1, company: "Harbor Grid", role: "Designer" };

async function told(mode: "off" | "sound" | "banner" | "both", isFront = false) {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  const did: string[] = [];
  const pressed: (() => void)[] = [];
  const tell = outsideNotice({
    mode: () => mode,
    inFront: () => isFront,
    beep: () => did.push("beep"),
    draw: ({ title, body }, sound, press) => {
      did.push(`${title}: ${body}${sound ? " with a sound" : ""}`);
      pressed.push(press);
      return { close: () => did.push("closed") };
    },
    t: i18n.t,
    open: () => did.push("opened"),
  });
  return { tell, did, press: () => pressed.at(-1)?.() };
}

const SAYS = "An agent outside ApplyCalm suggests a job: Designer, Harbor Grid";

void test("it tells of a job once, and goes with its card", async () => {
  const { tell, did } = await told("banner");
  tell(JOB);
  tell(JOB);
  assert.deepEqual(did, [SAYS]);
  tell(undefined);
  tell({ ...JOB, card: 2 });
  assert.deepEqual(did, [SAYS, "closed", SAYS]);
});

void test("a press opens the page with the card, and only a press does", async () => {
  const { tell, did, press } = await told("both");
  tell(JOB);
  assert.deepEqual(did, [`${SAYS} with a sound`]);
  press();
  assert.deepEqual(did.slice(1), ["closed", "opened"]);
});

void test("it follows the person's choice, and no banner covers an app they look at", async () => {
  const cases = [
    ["off", false, []],
    ["sound", false, ["beep"]],
    ["banner", true, []],
    ["both", true, ["beep"]],
  ] as const;
  for (const [mode, isFront, expected] of cases) {
    const { tell, did } = await told(mode, isFront);
    tell(JOB);
    assert.deepEqual(did, expected, mode);
  }
});
