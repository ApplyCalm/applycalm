import { actTab } from "@applycalm/browser-engine/act";
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { GuardPlaybook } from "@applycalm/browser-engine/guard/act";
import { agentDrives } from "@applycalm/browser-engine/owner";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import type { WebContents } from "electron";
import type { Page } from "playwright-core";

type Scenario = "take" | "abort" | "submit" | "shadow" | "listener";
const book: GuardPlaybook = {
  status: "tested",
  allowedButtons: ["Reveal details"],
  submitRequests: [],
  multiStep: false,
};

function mount(shadow: boolean) {
  const form = document.createElement("form");
  form.method = "get";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    form.dataset["sent"] = "yes";
  });
  const button = document.createElement(shadow ? "div" : "button");
  button.id = "pending";
  button.setAttribute("role", "button");
  button.setAttribute("aria-label", "Reveal details");
  button.setAttribute("type", "button");
  button.textContent = "Reveal details";
  button.addEventListener("click", (event) => {
    button.setAttribute("type", "submit");
    if (event.defaultPrevented) return;
    form.dataset["clicked"] = "yes";
  });
  if (shadow) {
    button.attachShadow({ mode: "open" }).append(document.createElement("button"));
  } else {
    form.style.paddingTop = "200vh";
    const cover = document.createElement("div");
    cover.id = "cover";
    cover.style.cssText = "position:fixed;inset:0;z-index:999";
    form.append(cover);
  }
  form.append(button);
  document.body.replaceChildren(form);
  window.scrollTo(0, 0);
}

async function uncover(page: Page, scenario: Scenario, stop: () => void) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const observer = new IntersectionObserver(([entry]) => {
          if (!entry?.isIntersecting) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(document.getElementById("pending") ?? document.body);
      }),
  );
  stop();
  await page.evaluate((mutate) => {
    if (mutate) document.getElementById("pending")?.setAttribute("type", "submit");
    document.getElementById("cover")?.remove();
  }, scenario === "submit");
}

async function pendingClick(reader: PageReader, tab: WebContents, page: Page, scenario: Scenario) {
  const controller = new AbortController();
  const owner = agentDrives(tab, () => undefined);
  try {
    await page.evaluate(mount, scenario === "shadow");
    const read = await reader.snapshot();
    const tree = "read" in read ? read.read.tree : "";
    const ref = [...elementsOf(tree)].find(([, s]) => s.name === "Reveal details")?.[0];
    if (!ref) throw new Error("Missing fixture button");
    if (scenario === "shadow")
      await page.evaluate(() => Reflect.deleteProperty(DocumentFragment.prototype, "children"));
    const scope = {
      ended: controller.signal,
      mayDrive: owner.agentMay,
      folder: "",
      confirmedSites: [tab.getURL()],
      playbookFor: () => book,
    };
    const action = owner
      .agentActs(() => actTab(reader, scope, { kind: "click", ref }))
      .catch((error: unknown) => {
        if (
          controller.signal.aborted &&
          error instanceof Error &&
          error.message === "The turn has ended."
        )
          return "ended";
        throw error;
      });
    if (scenario !== "shadow")
      await uncover(page, scenario, () => {
        if (scenario === "take") owner.toPerson();
        if (scenario === "abort") controller.abort();
      });
    const answer = await action;
    const events = await page.evaluate(() =>
      Object.fromEntries(Object.entries(document.forms[0]?.dataset ?? {})),
    );
    return { answer, events };
  } finally {
    owner.stop();
  }
}

async function privateValue(reader: PageReader, page: Page) {
  await page.evaluate(() => {
    const field = document.createElement("input");
    field.setAttribute("aria-label", "Reference");
    field.setAttribute("autocomplete", "one-time-code");
    field.value = "made-up-private-value";
    document.body.replaceChildren(field);
    const original = Object.getOwnPropertyDescriptor(Element.prototype, "getAttribute")?.value;
    if (typeof original !== "function") throw new Error("Missing attribute reader");
    Element.prototype.getAttribute = function (name) {
      return name === "autocomplete" ? null : original.call(this, name);
    };
  });
  const read = await reader.snapshot();
  if (!("read" in read)) throw new Error("Missing private field snapshot");
  return read.read.tree;
}

function mountPicker(recycle: boolean) {
  const field = document.createElement("input");
  field.setAttribute("role", "combobox");
  field.setAttribute("aria-label", "Office");
  field.setAttribute("aria-controls", "offices");
  field.setAttribute("aria-expanded", "true");
  const list = document.createElement("div");
  list.id = "offices";
  list.setAttribute("role", "listbox");
  list.style.marginTop = "200vh";
  const option = document.createElement("div");
  option.setAttribute("role", "option");
  option.textContent = "Paris";
  option.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    field.value = option.textContent ?? "";
  });
  list.append(option);
  document.body.replaceChildren(field, list);
  window.scrollTo(0, 0);
  if (!recycle) return;
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return;
    observer.disconnect();
    option.textContent = "Lyon";
  });
  observer.observe(option);
}

async function pickOffice(
  reader: PageReader,
  tab: WebContents,
  page: Page,
  scenario: "reused" | "stable" | "miss",
) {
  await page.evaluate(mountPicker, scenario === "reused");
  const read = await reader.snapshot();
  const tree = "read" in read ? read.read.tree : "";
  const ref = [...elementsOf(tree)].find(([, seen]) => seen.name === "Office")?.[0];
  if (!ref) throw new Error("Missing fixture combobox");
  const owner = agentDrives(tab, () => undefined);
  try {
    const scope = {
      ended: new AbortController().signal,
      folder: "",
      confirmedSites: [page.url()],
      playbookFor: () => book,
      mayDrive: owner.agentMay,
    };
    const option = scenario === "miss" ? "Rome" : "Paris";
    const answer = await owner.agentActs(() =>
      actTab(reader, scope, { kind: "select", ref, option }),
    );
    return {
      answer,
      taken: owner.isPersons(),
      shown: await page.getByRole("option").textContent(),
      value: await page.getByRole("combobox").inputValue(),
    };
  } finally {
    owner.stop();
  }
}

export async function pendingClicks(reader: PageReader, tab: WebContents) {
  const page = await reader.inRead(async (current) => current);
  if (!page) throw new Error("Missing form page");
  const reused = await pickOffice(reader, tab, page, "reused");
  const stable = await pickOffice(reader, tab, page, "stable");
  const miss = await pickOffice(reader, tab, page, "miss");
  const results: unknown[] = [];
  const scenarios: Scenario[] = ["take", "abort", "submit", "listener", "shadow"];
  for (const scenario of scenarios) results.push(await pendingClick(reader, tab, page, scenario));
  return { results, reused, stable, miss, snapshot: await privateValue(reader, page) };
}
