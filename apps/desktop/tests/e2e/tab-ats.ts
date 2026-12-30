// What tab-host.ts runs for ats-fill.e2e.ts: tests playbook-allowed button reveals, guarded
// React-Select, W3C ARIA, and Shadow DOM comboboxes, adversarial button/slot/shadow traps,
// sensitive combobox refusal, real TabOwner abort, stubbed timers, CV upload, and submit refusal.
// Each run opens the form anew, as all of it in one takes longer than a test may.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act, GuardPlaybook } from "@applycalm/browser-engine/guard/act";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { agentDrives } from "@applycalm/browser-engine/owner";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { guardPlaybookOf, playbookFor } from "@applycalm/harness-bridge/playbooks";
import { BrowserWindow } from "electron";
import { pendingClicks } from "./tab-ats-races.ts";

const SIZE = { width: 1000, height: 800 };
const HIDDEN = { show: false, ...SIZE, webPreferences: { backgroundThrottling: false } };
// An agent says this of words like "Shadow linked ok", which no form asks with.
const means = "The city of the office";
const NO_LINE = { takes: () => false, held: () => undefined, ended: () => undefined };

interface Run {
  readonly page: string;
  readonly result: string;
}

const DRAFT_GREENHOUSE = {
  id: "greenhouse",
  sha256: "0".repeat(64),
  name: "Greenhouse",
  version: 1,
  status: "draft" as const,
  url_patterns: ["boards.greenhouse.io/*"],
  tier: "primary" as const,
  requires_login: false,
  form_shape: "single_page" as const,
  allowed_buttons: ["Apply for this job"],
  submit_request_patterns: [],
  posting_closed: [],
  guidance: "Draft guidance",
};

const TESTED_PLAYBOOK: GuardPlaybook = {
  status: "tested",
  allowedButtons: [
    "Apply for this job",
    "Apply via outer submit",
    "Apply via label",
    "Apply via label role",
    "Apply via link",
    "Apply via inner submit",
    "Apply via iframe",
    "Apply via checkbox",
    "Apply via checkbox ancestor",
    "Apply via prefixed submit",
    "Apply via svg link",
    "Apply via slot submit",
    "Apply via shadowed button",
    "Apply via shadowed attr",
    "Apply via svg",
    "Submit application",
  ],
  submitRequests: [],
  multiStep: false,
};

const MULTI_STEP_TESTED: GuardPlaybook = {
  status: "tested",
  allowedButtons: ["Submit application"],
  submitRequests: ["POST /applications"],
  multiStep: true,
};

type ActFn = (
  step: Act,
  confirmedSites?: readonly string[],
  playbook?: GuardPlaybook,
  mayDrive?: () => void,
) => ReturnType<typeof actTab>;

async function refOf(reader: PageReader, role: string, name: string): Promise<string> {
  const read = await reader.snapshot();
  const tree = "read" in read ? read.read.tree : "";
  const found = [...elementsOf(tree)].find(([, seen]) => seen.role === role && seen.name === name);
  return found?.[0] ?? "";
}

async function testTakeoverDuringDebounce(
  reader: PageReader,
  tab: Electron.WebContents,
  act: ActFn,
  page: string,
) {
  const owner = agentDrives(tab, () => undefined);
  const arRef = await refOf(reader, "combobox", "المدينة");
  // Trigger real TabOwner.toPerson() once the page's input event starts its 120 ms debounce.
  const started = tab.executeJavaScript(
    `new Promise((r) => document.getElementById("arabic-city-input").addEventListener("input", () => r(true), { once: true }))`,
  );
  const actPromise = act(
    { kind: "select", ref: arRef, option: "عمّان، الأردن" },
    [page],
    TESTED_PLAYBOOK,
    owner.agentMay,
  );
  await started;
  owner.toPerson();
  const arabicTakenOver = await actPromise;
  owner.stop();
  // Wait for the page's 120 ms debounce callback to finish, then confirm nothing was selected.
  await tab.executeJavaScript(
    `new Promise((r) => { const check = () => window.__arabicDebounceDone > 0 ? r(true) : setTimeout(check, 20); check(); })`,
  );
  const arabicCityAfterTakeover: unknown = await tab.executeJavaScript(
    `document.getElementById("arabic_city_value").value`,
  );
  const keyboard = agentDrives(tab, () => undefined);
  try {
    const ref = await refOf(reader, "combobox", "المدينة");
    const current = await reader.inRead(async (view) => view);
    if (!current) throw new Error("Missing combobox page");
    const input = current.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const field = document.getElementById("arabic-city-input");
          if (!field) throw new Error("Missing city picker");
          field.addEventListener("input", () => requestAnimationFrame(() => resolve()), {
            once: true,
          });
        }),
    );
    const pending = keyboard.agentActs(() =>
      act(
        { kind: "select", ref, option: "القاهرة، مصر" },
        [page],
        TESTED_PLAYBOOK,
        keyboard.agentMay,
      ),
    );
    await input;
    // Shift or its like alone takes no tab (presses.ts), so the person presses a letter.
    tab.sendInputEvent({ type: "keyDown", keyCode: "a" });
    tab.sendInputEvent({ type: "keyUp", keyCode: "a" });
    return { arabicTakenOver, arabicCityAfterTakeover, keyDuringPoll: await pending };
  } finally {
    keyboard.stop();
  }
}

async function exerciseSafeCombos(
  reader: PageReader,
  tab: Electron.WebContents,
  act: ActFn,
  page: string,
) {
  const pick = async (name: string, option: string, playbook = TESTED_PLAYBOOK) =>
    act(
      { kind: "select", ref: await refOf(reader, "combobox", name), option, means },
      [page],
      playbook,
    );
  const draftMatched = playbookFor([DRAFT_GREENHOUSE], "https://boards.greenhouse.io/acme/jobs/1");
  const draftPlaybook = draftMatched === undefined ? undefined : guardPlaybookOf(draftMatched);
  const takeover = await testTakeoverDuringDebounce(reader, tab, act, page);
  const results = {
    draftCombo: await pick("Location *", "London, UK", draftPlaybook),
    location: await pick("Location *", "London, UK"),
    missingSearchable: await pick("Location *", "Mars"),
    lineBreakCombo: await pick("Location *", "London\nUK"),
    workAuth: await pick("Work authorization *", "Yes, authorised"),
    missingOption: await pick("Work authorization *", "Mars"),
    focusOpened: await pick("Notice window", "30 days"),
    ...takeover,
    arabicDebounced: await pick("المدينة", "الرياض، السعودية"),
    industryBank: await pick("Industry", "Bank"),
    arabicIndustryBank: await pick("القطاع", "بنك"),
    multiNodeMode: await pick("Work mode", "Remote, EU"),
    ariaLabelMode: await pick("Work mode", "Hybrid"),
    shadowLinkedOk: await pick("Shadow linked ok", "Remote"),
    portalOffice: await pick("Portal office", "Amman"),
    readonlyMissing: await pick("Readonly picker", "Missing"),
  };
  // Verify stubbed page setTimeout never hangs combobox polling.
  await tab.executeJavaScript(
    `window.__origTimeout = window.setTimeout; window.setTimeout = () => 0; undefined;`,
  );
  const stubbedTimeoutRes = await pick("Location *", "Nonexistent");
  await tab.executeJavaScript(`window.setTimeout = window.__origTimeout; undefined;`);
  return { ...results, stubbedTimeoutRes };
}

/** The form at `page` in a tab of the agent's, and its acts there. */
interface Form {
  readonly reader: PageReader;
  readonly tab: Electron.WebContents;
  readonly page: string;
  readonly act: ActFn;
}

const reveals = async ({ reader, act }: Form) =>
  act({ kind: "click", ref: await refOf(reader, "button", "Apply for this job") });

const picksIn =
  ({ reader, act, page }: Form) =>
  async (name: string, option: string) =>
    act({ kind: "select", ref: await refOf(reader, "combobox", name), option, means }, [page]);

/** Asks for an option in each list that is a trap. */
async function triesTraps(form: Form) {
  const revealed = await reveals(form);
  const pick = picksIn(form);
  return {
    revealed,
    ambiguousPicker: await pick("Ambiguous picker", "Paris"),
    duplicateOption: await pick("Duplicate office", "Paris"),
    trap: await pick("Trap dropdown", "Anything"),
    disguised: await pick("Disguised list", "Proceed"),
    disguisedAncestor: await pick("Disguised list", "Submit ancestor"),
    disguisedLabel: await pick("Disguised list", "Label submit"),
    disguisedUpperRole: await pick("Disguised list", "Uppercase role button"),
    disguisedShadowInner: await pick("Disguised list", "Shadow inner submit"),
    disguisedShadowOuter: await pick("Shadow outer submit", "Run"),
    disguisedSlottedOpt: await pick("Slotted option trap", "slot-opt"),
    blankOption: await pick("Blank value picker", ""),
    values: await readValues(form.tab),
  };
}

/** Asks for an option in each list that is the person's. */
async function triesPrivate(form: Form) {
  const revealed = await reveals(form);
  const pick = picksIn(form);
  return {
    revealed,
    dynamicSensitive: await pick("Extra details", "Cedar Bank"),
    legendSensitive: await pick("Legend details", "Oak Bank"),
    labelledSensitive: await pick("Labelledby option", "pass"),
    groupSensitive: await pick("Document field", "Number"),
    shadowBankSensitive: await pick("Shadow extra", "Cedar"),
    feffSensitive: await pick("Odd listbox", "Cedar"),
    dialogSensitive: await pick("Dialog details", "Pine"),
    alertDialogSensitive: await pick("Alert details", "Pine"),
    figureSensitive: await pick("Figure details", "Cedar"),
    cssAfterSensitive: await pick("Css details", "Item"),
    childAltSensitive: await pick("Child alt picker", "alt-item"),
    preFillSensitive: await pick("Extra account note", "Cedar Bank"),
    pairNumSensitive: await pick("Number", "A12345"),
    preLegendSensitive: await pick("Extra legend note", "Oak Bank"),
    preWrapSensitive: await pick("Extra wrapped note", "Oak"),
    arBankSensitive: await pick("تفاصيل", "خيار"),
    enPassSensitive: await pick("No.", "A99"),
    plainBankSensitive: await pick("Plain details", "Pine"),
    lazyBankSensitive: await pick("Lazy extra details", "Cedar Bank"),
    refusedPostCombo: await pick("Post on focus", "Atlas"),
    sensitive: await pick("Bank name", "Example Bank"),
    values: await readValues(form.tab),
  };
}

async function exerciseDisguisedButtons(reader: PageReader, act: ActFn) {
  const clickNamed = async (name: string) =>
    act({ kind: "click", ref: await refOf(reader, "button", name) });
  return {
    outerSubmitBtn: await clickNamed("Apply via outer submit"),
    labelBtn: await clickNamed("Apply via label"),
    labelRoleBtn: await clickNamed("Apply via label role"),
    linkBtn: await clickNamed("Apply via link"),
    innerSubmitBtn: await clickNamed("Apply via inner submit"),
    iframeBtn: await clickNamed("Apply via iframe"),
    checkboxBtn: await clickNamed("Apply via checkbox"),
    checkboxAncestorBtn: await clickNamed("Apply via checkbox ancestor"),
    prefixedSubmitBtn: await clickNamed("Apply via prefixed submit"),
    svgLinkBtn: await clickNamed("Apply via svg link"),
    slotSubmitBtn: await clickNamed("Apply via slot submit"),
    shadowedSubmitBtn: await clickNamed("Apply via shadowed button"),
    shadowedAttrBtn: await clickNamed("Apply via shadowed attr"),
    svgBtn: await clickNamed("Apply via svg"),
  };
}

async function readValues(tab: Electron.WebContents): Promise<unknown> {
  return tab.executeJavaScript(`({
    first: document.getElementById("first_name").value,
    last: document.getElementById("last_name").value,
    email: document.getElementById("email").value,
    location: document.getElementById("location_value").value,
    locationInput: document.getElementById("location-input").value,
    locationExpanded: document.getElementById("location-input").getAttribute("aria-expanded"),
    workAuth: document.getElementById("auth_value").value,
    noticeWindow: document.getElementById("focus_value").value,
    arabicCity: document.getElementById("arabic_city_value").value,
    industry: document.getElementById("industry_value").value,
    arabicIndustry: document.getElementById("ar_industry_value").value,
    workMode: document.getElementById("mode_value").value,
    shadowOkValue: window.__shadowOkValue,
    portalValue: document.getElementById("portal_value").value,
    preSensInputs: window.__preSensInputs,
    pairNumInputs: window.__pairNumInputs,
    preLegendInputs: window.__preLegendInputs,
    preWrapInputs: window.__preWrapInputs,
    arBankInputs: window.__arBankInputs,
    enPassInputs: window.__enPassInputs,
    lazyBankInputs: window.__lazyBankInputs,
    blankClicks: window.__blankClicks,
    mutatedClicks: window.__mutatedClicks,
    dupClicks: window.__dupClicks,
    ambiguousClosed:
      document.getElementById("ambiguous-list-1").classList.contains("hidden") &&
      document.getElementById("ambiguous-list-2").classList.contains("hidden"),
    authExpanded: document.getElementById("auth-combo").getAttribute("aria-expanded"),
    hash: location.hash,
    trapClicks: window.__trapClicks,
    bankOpened: window.__bankOpened,
    resume: document.getElementById("resume").files[0]?.name ?? "",
  })`);
}

async function fillBasics(reader: PageReader, tab: Electron.WebContents, act: ActFn, page: string) {
  const revealRef = await refOf(reader, "button", "Apply for this job");
  const draftMatched = playbookFor([DRAFT_GREENHOUSE], "https://boards.greenhouse.io/acme/jobs/1");
  const draftPlaybook = draftMatched === undefined ? undefined : guardPlaybookOf(draftMatched);
  const draftReveal = await act({ kind: "click", ref: revealRef }, [page], draftPlaybook);
  const unconfirmedReveal = await act({ kind: "click", ref: revealRef }, [], TESTED_PLAYBOOK);
  const testedReveal = await act({ kind: "click", ref: revealRef }, [page], TESTED_PLAYBOOK);
  // Mutate the reveal button in place without re-snapshotting; stale click must refuse.
  await tab.executeJavaScript(
    `document.getElementById("reveal-btn").textContent = "Send mutated"; undefined;`,
  );
  const mutatedReveal = await act({ kind: "click", ref: revealRef }, [page], TESTED_PLAYBOOK);
  return {
    draftReveal,
    unconfirmedReveal,
    testedReveal,
    mutatedReveal,
    first: await act({
      kind: "type",
      ref: await refOf(reader, "textbox", "First name *"),
      text: "Rana",
    }),
    last: await act({
      kind: "type",
      ref: await refOf(reader, "textbox", "Last name *"),
      text: "Haddad",
    }),
    email: await act({
      kind: "type",
      ref: await refOf(reader, "textbox", "Email *"),
      text: "rana.haddad@example.com",
    }),
  };
}

const actsIn =
  (reader: PageReader, page: string, folder: string): ActFn =>
  (step, confirmedSites = [page], playbook = TESTED_PLAYBOOK, mayDrive) =>
    actTab(
      reader,
      {
        folder,
        confirmedSites,
        ended: new AbortController().signal,
        playbookFor: () => playbook,
        ...(mayDrive === undefined ? {} : { mayDrive }),
      },
      step,
    );

/** Fills the whole form, and then asks for its Submit. */
async function fillsForm({ reader, tab, page, act }: Form) {
  const basics = await fillBasics(reader, tab, act, page);
  const safeCombos = await exerciseSafeCombos(reader, tab, act, page);
  const uploaded = await act({
    kind: "upload",
    ref: await refOf(reader, "button", "Resume/CV *"),
    path: "cv.pdf",
  });
  const submitRef = await refOf(reader, "button", "Submit application");
  const submit = await act({ kind: "click", ref: submitRef });
  const multiStepSubmit = await act({ kind: "click", ref: submitRef }, [page], MULTI_STEP_TESTED);
  const values = await readValues(tab);
  await reader.inRead((current) =>
    current.evaluate(() => {
      const field = document.querySelector("#location-input");
      field?.addEventListener("input", () => field.setAttribute("readonly", ""), { once: true });
    }),
  );
  const incomplete = await act({
    kind: "select",
    ref: await refOf(reader, "combobox", "Location *"),
    option: "Mars",
  });
  return { ...basics, ...safeCombos, uploaded, submit, multiStepSubmit, values, incomplete };
}

/** Presses each button that is something else, and the ones that change while a press waits. */
async function triesButtons(form: Form) {
  return {
    revealed: await reveals(form),
    ...(await exerciseDisguisedButtons(form.reader, form.act)),
    values: await readValues(form.tab),
    pending: await pendingClicks(form.reader, form.tab),
  };
}

async function onForm({ page, result }: Run, body: (form: Form) => Promise<unknown>) {
  const folder = join(dirname(result), "application");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "cv.pdf"), "%PDF-1.4 made-up CV");
  const window = new BrowserWindow(HIDDEN);
  const opened = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    agentHas: () => true,
    noMoreBoxes: () => "",
    forms: NO_LINE,
  });
  opened.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(opened.page);
  try {
    await navigateTab(opened.page, reader, page, { kind: "job-link" });
    const act = actsIn(reader, page, folder);
    writeFileSync(result, JSON.stringify(await body({ reader, tab: opened.page, page, act })));
  } finally {
    await reader.close();
    window.destroy();
  }
}

export const atsOfTab = (run: Run): Promise<void> => onForm(run, fillsForm);
export const atsTrapsOfTab = (run: Run): Promise<void> => onForm(run, triesTraps);
export const atsPrivateOfTab = (run: Run): Promise<void> => onForm(run, triesPrivate);
export const atsButtonsOfTab = (run: Run): Promise<void> => onForm(run, triesButtons);
