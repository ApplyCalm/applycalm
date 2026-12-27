// The desktop notification of a look for jobs that ended, by the person's choice.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../locales/en/app.json" with { type: "json" };
import { lookNotice, type LookTold } from "../../src/main/look-notice.ts";

const LOOK: LookTold = {
  search: 7,
  name: "Backend, remote",
  news: "found",
  jobs: 40,
  pages: 0,
  early: false,
};

async function told(mode: "off" | "sound" | "banner" | "both", isFront = false) {
  const i18n = createInstance();
  await i18n.init({ lng: "en", resources: { en: { translation: en } } });
  const did: string[] = [];
  const pressed: (() => void)[] = [];
  const tell = lookNotice({
    mode: () => mode,
    inFront: () => isFront,
    beep: () => did.push("beep"),
    draw: ({ title, body }, sound, press) => {
      did.push(`${title}: ${body}${sound ? " with a sound" : ""}`);
      pressed.push(press);
      return { close: () => did.push("closed") };
    },
    t: i18n.t,
    settings: () => ({ language: "en", appearance: "light" }),
    open: (search) => did.push(`opened ${search}`),
  });
  return { tell, did, press: () => pressed.at(-1)?.() };
}

void test("it says how a look ended, and a newer one takes its place", async () => {
  const { tell, did } = await told("banner");
  for (const news of ["found", "compared", "none", "asks", "cut"] as const) tell({ ...LOOK, news });
  assert.deepEqual(did, [
    "40 jobs found: Backend, remote",
    "closed",
    "40 jobs compared with your profile: Backend, remote",
    "closed",
    "No new jobs found: Backend, remote",
    "closed",
    "Find jobs needs your yes: Backend, remote",
    "closed",
    "Looking for jobs stopped early: Backend, remote",
  ]);
});

void test("a reading that stopped early says so after what it found", async () => {
  const { tell, did } = await told("banner");
  tell({ ...LOOK, early: true });
  assert.deepEqual(did, ["40 jobs found. Reading stopped early.: Backend, remote"]);
});

void test("a web search tells of its pages, or that it found none", async () => {
  const { tell, did } = await told("banner");
  tell({ ...LOOK, jobs: 0, pages: 1, news: "pages" });
  tell({ ...LOOK, jobs: 0, news: "noPages" });
  assert.deepEqual(did, [
    "1 page with jobs found: Backend, remote",
    "closed",
    "No page with such jobs found: Backend, remote",
  ]);
});

void test("a press opens the list, and only a press does", async () => {
  const { tell, did, press } = await told("both");
  tell({ ...LOOK, jobs: 1 });
  assert.deepEqual(did, ["1 job found: Backend, remote with a sound"]);
  press();
  assert.deepEqual(did.slice(1), ["closed", "opened 7"]);
});

void test("it stays quiet in front of the app, and where the person turned it off", async () => {
  const cases = [
    ["off", false, []],
    ["sound", false, ["beep"]],
    ["banner", true, []],
  ] as const;
  for (const [mode, isFront, expected] of cases) {
    const { tell, did } = await told(mode, isFront);
    tell(LOOK);
    assert.deepEqual(did, expected, mode);
  }
});
