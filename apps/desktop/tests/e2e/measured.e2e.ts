// The measured pass of DESIGN.md step 5 on the preview pages, at the usual and the smallest
// window size, in light and dark, in English and Arabic. It keeps a picture of each in
// apps/desktop/dist/e2e/shots for the owner, with review.html, a page of those that wait.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, test } from "node:test";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { measure, measureWithParts, mirrorFaults, watchProblems } from "./measure.ts";
import { approvalFault, approvedFile, approvedPicture, pictureChange } from "./pictures.ts";
import { type Kept, stillPage, takePicture, writeReview } from "./pictures.ts";
import { liesOver, type Part } from "./page-facts.ts";
import { faintFieldFaults, layeredFields, plantFaintFields } from "./plants.ts";

const neverInFront = watchFront();
const SIZES = [
  { name: "usual", width: 1280, height: 800 },
  { name: "smallest", width: 960, height: 640 },
] as const;
// The Workspace opens on the application ready to submit. Each other one shows another card
// waiting, Brightwater a posting that closed, and "new" no application yet. Kestrel's run shows
// the states drawn on 2026-12-02, which the owner has not seen yet: at work before it read the
// job, Codex not signed in, the person's Stop, the site the person turned down, and the question
// about another provider; and, drawn on 2026-12-03, no CV to propose after the person's yes, and
// the fit card the person skipped, then moved back to In progress (drawn while the owner was
// away). The CVs page opens
// on the CV used last, "unused" opens a CV no application has used, and "empty" has none. A row
// of My profile opens its form, and "remove" after it opens the dialog that asks first, as "keep-out"
// opens the one that names the CVs an entry leaves, drawn on 2026-12-08. Saved answers
// shows a search some answers hold, one none holds, answers not read, and a long and an Arabic answer's
// form, drawn on 2026-12-03 while the owner was away, as is Saltmarsh's record with its CV shown.
// Under error/, errors/ and error-lost/ a page shows an error nothing caught: once, again and again,
// and once with the log not written, which the owner approved on 2026-12-04.
// Kestrel's held form shows held, sent, and not sent once Hand back dropped it, approved the same day,
// and no answer from the site after Send it, drawn while the owner was away.
// Settings' Providers, drawn on 2026-12-06 as T3 Code's, shows each provider's states. Kestrel's
// "agent", drawn on 2026-12-07 while the owner was away, shows the feed's line when another agent
// takes the application over, and the agent picker in the message box.
const SCREENS = [
  "workspace",
  "workspace/new",
  "first",
  "first/settings",
  "settings",
  "settings/claude",
  "settings/antigravity",
  "settings/opencode",
  "settings/pi",
  "settings/codex/signed-out",
  "settings/codex/signing-in",
  "settings/codex/sign-in-page",
  "settings/codex/sign-in-not-opened",
  "settings/codex/changing-account",
  "settings/codex/nothing",
  "settings/claude/installing",
  "settings/kiro/install-failed",
  "settings/codex/checking",
  "settings/codex/failed",
  "settings/codex/custom",
  "first/applications",
  "first/profile",
  "first/profile/contact",
  "first/answers",
  "workspace/kestrel",
  "workspace/kestrel/reading",
  "workspace/kestrel/failed",
  "workspace/kestrel/stopped",
  "workspace/kestrel/refused",
  "workspace/kestrel/provider",
  "workspace/kestrel/nocv",
  "workspace/kestrel/skipped",
  "workspace/kestrel/movedBack",
  "workspace/kestrel/tailored",
  "workspace/kestrel/unchanged",
  "workspace/kestrel/notSaved",
  "workspace/kestrel/filling",
  "workspace/kestrel/took",
  "workspace/kestrel/downloaded",
  "workspace/kestrel/popup",
  "workspace/kestrel/agent",
  "workspace/kestrel/reasoning",
  "workspace/kestrel/messages",
  "workspace/kestrel/handedOver",
  "workspace/kestrel/held",
  "workspace/kestrel/heldSent",
  "workspace/kestrel/heldNotSent",
  "workspace/kestrel/heldNoAnswer",
  "workspace/kestrel/asked",
  "workspace/saffron",
  "workspace/tallbird",
  "workspace/orchard",
  "workspace/waha",
  "workspace/brightwater",
  "applications",
  "applications/pebblestone",
  "applications/saltmarsh",
  "applications/saltmarsh/cv",
  "applications/rimal",
  "applications/quillmark",
  "applications/copperleaf",
  "profile",
  "profile/clinic-booking",
  "profile/contact",
  "profile/new-job",
  "profile/lumen-atlas/new",
  "profile/lumen-atlas",
  "profile/lumen-atlas/remove",
  "profile/charting-library/keep-out",
  "profile/code-club",
  "profile/code-club/remove",
  "profile/new-study",
  "profile/web-accessibility",
  "cv",
  "cv/frontend",
  "cv/unused",
  "cv/empty",
  "cv/import",
  "cv/import/ready",
  "cv/import/problems",
  "cv/import/reading",
  "cv/import/provider",
  "cv/import/refused",
  "cv/import/nothing",
  "cv/import/review",
  "cv/import/no-name",
  "cv/import/failed",
  "cv/import/edit",
  "answers",
  "answers/search",
  "answers/none",
  "answers/failed",
  "answers/accessibility",
  "answers/relocate",
  "answers/salary/remove",
  "error/workspace/kestrel/filling",
  "errors/applications",
  "error-lost/answers",
] as const;
const LANGUAGES = ["en", "ar"] as const;
const ENGLISH = { language: "en", appearance: "light" } as const;
const ARABIC = { language: "ar", appearance: "light" } as const;
const kept: Kept = { folder: freshFolder("shots"), taken: [] };
/** How many pictures a whole pass takes: each screen at each size, in two languages, light and dark. */
const PICTURES = SCREENS.length * SIZES.length * LANGUAGES.length * 2;

interface Measured {
  readonly faults: readonly string[];
  readonly places: ReadonlyMap<string, readonly Part[]>;
}

async function allSettledValues<T>(promises: readonly Promise<T>[]): Promise<T[]> {
  const settled = await Promise.allSettled(promises);
  const errors = settled.flatMap((item) => (item.status === "rejected" ? [item.reason] : []));
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, "Multiple measured passes failed");
  return settled.flatMap((item) => (item.status === "fulfilled" ? [item.value] : []));
}

async function measureLanguage(
  language: Language,
  appearance: Appearance,
  signal: AbortSignal,
): Promise<Measured> {
  signal.throwIfAborted();
  const faults: string[] = [];
  const places = new Map<string, readonly Part[]>();
  const app = await startApp(freshFolder(`measured-${appearance}-${language}`), {
    language,
    appearance,
  });
  let closing: Promise<void> | undefined;
  const closeOnce = (): Promise<void> => {
    closing ??= app.close();
    return closing;
  };
  const onAbort = () => {
    void closeOnce();
  };
  signal.addEventListener("abort", onAbort, { once: true });
  if (signal.aborted) onAbort();
  try {
    const problems = watchProblems(app.page);
    for (const screen of SCREENS) {
      for (const size of SIZES) {
        signal.throwIfAborted();
        await setPageSize(app.page, size);
        await openScreen(app.page, screen);
        const where = `${screen}, ${language}, ${appearance}, ${size.name}`;
        const checked = await measureWithParts(app.page);
        faults.push(...checked.faults.map((fault) => `${where}: ${fault}`));
        places.set(`${screen} ${size.name}`, checked.parts);
        const name = `${screen}-${language}-${appearance}-${size.name}`;
        const waits = await takePicture(app.page, kept, name);
        faults.push(...waits.map((fault) => `${where}: ${fault}`));
      }
    }
    faults.push(...problems);
  } finally {
    signal.removeEventListener("abort", onAbort);
    await closeOnce();
  }
  return { faults, places };
}

// Keep peak apps at 2 on <6-core machines and 4 on 6+ cores, matching scripts/e2e.ts.
void describe("measured appearances", { concurrency: availableParallelism() >= 6 }, () => {
  // Also after a pass that failed: the page is how the owner reads what it found.
  after(() => void writeReview(kept, PICTURES));
  for (const appearance of ["light", "dark"] as const) {
    void test(`every preview page passes the measured pass in ${appearance}`, LIMIT, async (t) => {
      const stop = new AbortController();
      const signal = AbortSignal.any([t.signal, stop.signal]);
      const runOne = async (language: Language): Promise<Measured> => {
        try {
          return await measureLanguage(language, appearance, signal);
        } catch (error) {
          stop.abort();
          throw error;
        }
      };
      const [english, arabic] = await allSettledValues(LANGUAGES.map(runOne));
      const faults = [...(english?.faults ?? []), ...(arabic?.faults ?? [])];
      for (const [key, parts] of english?.places ?? [])
        faults.push(
          ...mirrorFaults(parts, arabic?.places.get(key) ?? []).map((f) => `${key}: ${f}`),
        );
      assert.deepEqual(faults, []);
    });
  }
});

void test(
  "no menu or overlay lies over the browser's page at the smallest size",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("measured-popups"), ARABIC);
    try {
      await setPageSize(app.page, SIZES[1]);
      await openScreen(app.page, "workspace");
      await app.page.locator("[data-part=sidebar-button]").click();
      await shown(app.page.locator("[data-overlay]"));
      const faults = [...(await measure(app.page))];
      await app.page.locator("[data-overlay] [data-part=person]").click();
      await shown(app.page.getByRole("menu"));
      faults.push(...(await measure(app.page)));
      await app.page.keyboard.press("Escape");
      await app.page.keyboard.press("Escape");
      await app.page.locator("[data-part=status]").click();
      await shown(app.page.getByRole("menu"));
      faults.push(...(await measure(app.page)));
      assert.deepEqual(faults, []);
    } finally {
      await app.close();
    }
  },
);

function plantFaults(): void {
  const pane = document.querySelector("[data-part=agent]") ?? document.body;
  const add = (tag: string, text: string) => {
    const element = document.createElement(tag);
    element.textContent = text;
    pane.prepend(element);
    return element;
  };
  add("h1", "A second first-level heading");
  add("p", "Tiny").style.fontSize = "10px";
  add("p", "Applied 2026-11-17");
  Object.assign(add("p", "Faint words"), { id: "planted-words" }).style.color = "#e6e6e6";
  add("p", "Bold words").style.fontWeight = "700";
  pane.prepend(document.createElement("button"));
  const cut = add("p", "A line far too long for the narrow box it sits in");
  Object.assign(cut.style, { width: "40px", overflow: "hidden", whiteSpace: "nowrap" });
  // An English title in a right-to-left line loses its beginning to the ellipsis.
  const title = add("p", "");
  Object.assign(title.style, {
    width: "80px",
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  });
  title.dir = "rtl";
  title.append(Object.assign(document.createElement("bdi"), { textContent: "An English title" }));
  // A short line in the other direction, left at its own start: the page's far edge.
  add("p", "سطر عربي قصير").dir = "auto";
  // The same in a bdi laid out as a block, as a flex item is.
  const block = document.createElement("bdi");
  block.style.display = "block";
  block.textContent = "بند عربي";
  pane.prepend(block);
  const over = add("p", "Over the product's name");
  const brand = document.querySelector("[data-part=brand]")?.getBoundingClientRect();
  Object.assign(over.style, {
    position: "fixed",
    top: `${brand?.top ?? 0}px`,
    insetInlineStart: "0",
  });
  for (const link of document.querySelectorAll("nav a")) link.setAttribute("aria-current", "page");
  const icon = document.querySelector("svg");
  if (icon !== null) icon.style.color = "#eeeeee";
  const small = document.querySelectorAll<SVGElement>("svg.lucide")[1];
  if (small !== undefined) Object.assign(small.style, { width: "14px", height: "14px" });
  const form = document.createElement("form");
  for (const field of [document.createElement("input"), document.createElement("input")]) {
    field.setAttribute("aria-label", "Email");
    form.append(field);
  }
  pane.prepend(form);
  const overlay = document.createElement("div");
  overlay.dataset["overlay"] = "";
  Object.assign(overlay.style, { position: "fixed", inset: "0", pointerEvents: "none" });
  document.body.append(overlay);
  console.error("A planted error");
}

void test("the measured pass reports each fault planted in a page", LIMIT, async () => {
  const app = await startApp(freshFolder("measured-planted"), ENGLISH);
  try {
    const problems = watchProblems(app.page);
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace");
    await app.page.evaluate(plantFaults);
    await app.page.evaluate(plantFaintFields);
    await app.page.evaluate(() => fetch("./missing.js").then(() => undefined));
    for (const name of layeredFields)
      assert.ok(await app.page.evaluate(liesOver, [`#over-${name}`, `#planted-${name}`] as const));
    const faults = [...(await measure(app.page)), ...problems];
    const expected = [
      /^2 first-level headings/,
      /^Text under 12 px/,
      /^Weight 700 outside the open application's role: "Bold words"/,
      /machine's form: "Applied 2026-11-17"/,
      /^axe color-contrast: .*#planted-words/,
      ...faintFieldFaults,
      /^axe button-name/,
      /^Cut off or scrolls sideways: p "A line far too long/,
      /^Cut at its beginning: p "An English title"/,
      /^Starts at the far edge: p "سطر عربي قصير"/,
      /^Starts at the far edge: bdi "بند عربي"/,
      /sits over|Over the product's name" sits/,
      /^More than one current entry/,
      /has a contrast of/,
      /^Icons in 2 sizes: 14, 16 px/,
      /^Two fields labelled "Email"/,
      /^A popup lies over the page/,
      /^Console error: A planted error/,
      /^404: .*missing\.js/,
    ];
    for (const pattern of expected)
      assert.ok(
        faults.some((fault) => pattern.test(fault)),
        `${pattern} in\n${faults.join("\n")}`,
      );
  } finally {
    await app.close();
  }
});

void test("an empty field the person's menu covers is weighed by the pass", LIMIT, async () => {
  const app = await startApp(freshFolder("measured-covered"), ARABIC);
  try {
    await setPageSize(app.page, SIZES[1]);
    await openScreen(app.page, "workspace");
    await app.page.locator("[data-part=sidebar-button]").click();
    await shown(app.page.locator("[data-overlay]"));
    await app.page.locator("[data-overlay] [data-part=person]").click();
    await shown(app.page.getByRole("menu"));
    assert.ok(await app.page.evaluate(liesOver, ["[role=menu]", "#composer"] as const));
    assert.deepEqual(await measure(app.page), []);
    const box = app.page.locator("#composer");
    await box.evaluate((field) => field.style.setProperty("color", "#e6e6e6"));
    const faint = /^Text under 4\.5 to 1: #composer is rgb\(230, 230, 230\) on rgb\([^\n]*$/;
    assert.match((await measure(app.page)).join("\n"), faint);
  } finally {
    await app.close();
  }
});

void test(
  "the picture comparison reports a picture that differs from its approved one",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("measured-compare"), ENGLISH);
    try {
      await setPageSize(app.page, SIZES[0]);
      await openScreen(app.page, "workspace/kestrel");
      await app.page.evaluate(stillPage);
      const picture = await app.page.screenshot();
      const own = approvedPicture("workspace/kestrel-en-light-usual");
      const other = approvedPicture("workspace/saffron-en-light-usual");
      assert.equal(await pictureChange(app.page, picture, own), undefined);
      const change = await pictureChange(app.page, picture, other);
      assert.match(change ?? "", /^\d+ pixels differ, from \(\d+, \d+\) to \(\d+, \d+\)$/);
      assert.equal(
        await approvalFault(app.page, picture, "workspace/kestrel-en-light-usual"),
        undefined,
      );
      // A page with no approved picture yet is one fault, so the pass still measures the rest.
      assert.equal(
        await approvalFault(app.page, picture, "workspace/nowhere-en-light-usual"),
        "no approved picture yet",
      );
    } finally {
      await app.close();
    }
  },
);

void test("the pass keeps a page of the pictures that wait", LIMIT, async () => {
  const app = await startApp(freshFolder("measured-review"), ENGLISH);
  try {
    await setPageSize(app.page, SIZES[0]);
    await openScreen(app.page, "workspace/kestrel");
    const own: Kept = { folder: freshFolder("measured-review-shots"), taken: [] };
    // Another screen's approved picture, so this one differs from it on every machine.
    for (const name of ["workspace/nowhere-en-light-usual", "workspace/saffron-en-light-usual"])
      assert.equal((await takePicture(app.page, own, name)).length, 1);
    const file = writeReview(own, 3);
    assert.equal(file, join(own.folder, "review.html"));
    const page = readFileSync(file, "utf8");
    assert.match(page, /took 2 of its 3 pictures.*2 wait.*1 differ.*1 have none/s);
    const links = [...page.matchAll(/ (?:src|href)="([^"#]+)"/g)].map(([, link]) =>
      resolve(own.folder, decodeURIComponent(link ?? "")),
    );
    // The new picture and its link; the changed one and its approved picture, each also linked
    // and laid over the other.
    assert.equal(links.length, 8);
    const now = ["nowhere", "saffron"].map((screen) =>
      join(own.folder, "workspace", `${screen}-en-light-usual.png`),
    );
    const files = [...now, approvedFile("workspace/saffron-en-light-usual")];
    assert.deepEqual(new Set(links), new Set(files));
    // The pass above wrote its own page, of every picture it had taken by then.
    const whole = kept.written === PICTURES ? "" : ` of its ${PICTURES}`;
    const passed = readFileSync(join(kept.folder, "review.html"), "utf8");
    assert.ok(passed.includes(`The measured pass took ${kept.written}${whole} pictures`));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
