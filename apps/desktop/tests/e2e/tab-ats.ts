// What tab-host.ts runs for ats-fill.e2e.ts: tests playbook-allowed button reveals, guarded
// React-Select and W3C ARIA comboboxes, adversarial combobox traps, sensitive combobox refusal,
// CV upload, and submit protection on a real Chromium tab in a hidden Electron window.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act, GuardPlaybook } from "@applycalm/browser-engine/guard/act";
import { navigateTab } from "@applycalm/browser-engine/navigate";
import { PersonsTab } from "@applycalm/browser-engine/owner";
import { type PageReader, pageReaderFor } from "@applycalm/browser-engine/snapshot";
import { openTab } from "@applycalm/browser-engine/tab";
import { BrowserWindow } from "electron";

const SIZE = { width: 1000, height: 800 };
const HIDDEN = { show: false, ...SIZE, webPreferences: { backgroundThrottling: false } };
const NO_LINE = { takes: () => false, held: () => undefined, ended: () => undefined };

interface Run {
  readonly page: string;
  readonly result: string;
}

const DRAFT_PLAYBOOK: GuardPlaybook = {
  status: "draft",
  allowedButtons: ["Apply for this job"],
  submitRequests: [],
  multiStep: false,
};

const TESTED_PLAYBOOK: GuardPlaybook = {
  status: "tested",
  allowedButtons: [
    "Apply for this job",
    "Apply via outer submit",
    "Apply via label",
    "Apply via link",
    "Apply via inner submit",
    "Apply via shadowed button",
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

async function exerciseComboboxes(reader: PageReader, act: ActFn, page: string) {
  const pick = async (name: string, option: string, playbook = TESTED_PLAYBOOK) =>
    act({ kind: "select", ref: await refOf(reader, "combobox", name), option }, [page], playbook);
  let checks = 0;
  const takeControlMidDebounce = () => {
    checks += 1;
    if (checks >= 7) throw new PersonsTab();
  };
  return {
    draftCombo: await pick("Location *", "London, UK", DRAFT_PLAYBOOK),
    location: await pick("Location *", "London, UK"),
    missingSearchable: await pick("Location *", "Mars"),
    workAuth: await pick("Work authorization *", "Yes, authorised"),
    missingOption: await pick("Work authorization *", "Mars"),
    focusOpened: await pick("Notice window", "30 days"),
    arabicTakenOver: await act(
      { kind: "select", ref: await refOf(reader, "combobox", "المدينة"), option: "عمّان، الأردن" },
      [page],
      TESTED_PLAYBOOK,
      takeControlMidDebounce,
    ),
    arabicDebounced: await pick("المدينة", "الرياض، السعودية"),
    industryBank: await pick("Industry", "Bank"),
    arabicIndustryBank: await pick("القطاع", "بنك"),
    multiNodeMode: await pick("Work mode", "Remote, EU"),
    ariaLabelMode: await pick("Work mode", "Hybrid"),
    ambiguousPicker: await pick("Ambiguous picker", "Paris"),
    trap: await pick("Trap dropdown", "Anything"),
    disguised: await pick("Disguised list", "Proceed"),
    disguisedAncestor: await pick("Disguised list", "Submit ancestor"),
    disguisedLabel: await pick("Disguised list", "Label submit"),
    disguisedUpperRole: await pick("Disguised list", "Uppercase role button"),
    disguisedShadowInner: await pick("Disguised list", "Shadow inner submit"),
    disguisedShadowOuter: await pick("Shadow outer submit", "Run"),
    dynamicSensitive: await pick("Extra details", "Cedar Bank"),
    legendSensitive: await pick("Legend details", "Oak Bank"),
    labelledSensitive: await pick("Labelledby option", "pass"),
    groupSensitive: await pick("Document field", "Number"),
    sensitive: await pick("Bank name", "Example Bank"),
  };
}

async function exerciseDisguisedButtons(reader: PageReader, act: ActFn) {
  const clickNamed = async (name: string) =>
    act({ kind: "click", ref: await refOf(reader, "button", name) });
  return {
    outerSubmitBtn: await clickNamed("Apply via outer submit"),
    labelBtn: await clickNamed("Apply via label"),
    linkBtn: await clickNamed("Apply via link"),
    innerSubmitBtn: await clickNamed("Apply via inner submit"),
    shadowedSubmitBtn: await clickNamed("Apply via shadowed button"),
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
    authExpanded: document.getElementById("auth-combo").getAttribute("aria-expanded"),
    hash: location.hash,
    trapClicks: window.__trapClicks,
    bankOpened: window.__bankOpened,
    resume: document.getElementById("resume").files[0]?.name ?? "",
  })`);
}

async function fillBasics(reader: PageReader, act: ActFn, page: string) {
  const revealRef = await refOf(reader, "button", "Apply for this job");
  return {
    draftReveal: await act({ kind: "click", ref: revealRef }, [page], DRAFT_PLAYBOOK),
    unconfirmedReveal: await act({ kind: "click", ref: revealRef }, [], TESTED_PLAYBOOK),
    testedReveal: await act({ kind: "click", ref: revealRef }, [page], TESTED_PLAYBOOK),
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

async function exerciseAtsForm(
  reader: PageReader,
  tab: Electron.WebContents,
  page: string,
  folder: string,
) {
  const act: ActFn = (step, confirmedSites = [page], playbook = TESTED_PLAYBOOK, mayDrive) =>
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
  const basics = await fillBasics(reader, act, page);
  const combos = await exerciseComboboxes(reader, act, page);
  const disguisedButtons = await exerciseDisguisedButtons(reader, act);
  const uploaded = await act({
    kind: "upload",
    ref: await refOf(reader, "button", "Resume/CV *"),
    path: "cv.pdf",
  });
  const submitRef = await refOf(reader, "button", "Submit application");
  const submit = await act({ kind: "click", ref: submitRef });
  const multiStepSubmit = await act({ kind: "click", ref: submitRef }, [page], MULTI_STEP_TESTED);
  return {
    ...basics,
    ...combos,
    ...disguisedButtons,
    uploaded,
    submit,
    multiStepSubmit,
    values: await readValues(tab),
  };
}

export async function atsOfTab({ page, result }: Run): Promise<void> {
  const folder = join(dirname(result), "application");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "cv.pdf"), "%PDF-1.4 made-up CV");
  const window = new BrowserWindow(HIDDEN);
  const opened = openTab(window, {
    onState: () => undefined,
    downloads: () => undefined,
    personDrives: () => false,
    forms: NO_LINE,
  });
  opened.place({ x: 0, y: 0, ...SIZE });
  const reader = pageReaderFor(opened.page);
  try {
    await navigateTab(opened.page, reader, page, { kind: "job-link" });
    const outcome = await exerciseAtsForm(reader, opened.page, page, folder);
    writeFileSync(result, JSON.stringify(outcome));
  } finally {
    await reader.close();
    window.destroy();
  }
}
