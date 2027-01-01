// A wait on the app's own page also reviews it as a designer would (AGENTS rule 30).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { drawnWhole, freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { textRuns } from "./page-facts.ts";
import {
  plantArrowButtons,
  plantEndlessFonts,
  plantFieldOnPage,
  plantHiddenPart,
  plantHiddenScreen,
  plantFilledButton,
  plantLateFade,
  plantHoverTiles,
  plantLists,
  plantLitRow,
  plantOffLine,
  plantRadios,
  plantRowField,
  plantSlowFade,
  plantStillFade,
  plantUnseenOffLine,
  plantUnseenScreens,
} from "./plants.ts";

const neverInFront = watchFront();

void test(
  "a wait checks the empty caret, placeholder and label against the page direction",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("shown-direction"), {
      language: "ar",
      appearance: "light",
    });
    try {
      const { page } = app;
      const field = page.locator("input[inputmode=url]");
      await shown(field);
      await field.evaluate((node) => {
        node.setAttribute("dir", "ltr");
        node.style.direction = "rtl";
      });
      await assert.rejects(shown(field), /empty input caret/);
      await field.evaluate((node) => {
        node.removeAttribute("dir");
        node.style.removeProperty("direction");
      });
      await shown(field);
      const rule = await page.evaluate(() => {
        const sheet = document.styleSheets[0];
        if (!sheet) throw new Error("The app has no stylesheet");
        return sheet.insertRule("input::placeholder { text-align: end }", sheet.cssRules.length);
      });
      await assert.rejects(shown(field), /input placeholder/);
      await page.evaluate((index) => document.styleSheets[0]?.deleteRule(index), rule);
      await page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync("input::placeholder { text-align: end }");
        sheet.disabled = true;
        document.adoptedStyleSheets.push(sheet);
      });
      await shown(field);
      await page.evaluate(() => {
        const sheet = document.adoptedStyleSheets.at(-1);
        if (!sheet) throw new Error("Missing placeholder stylesheet");
        sheet.disabled = false;
      });
      await assert.rejects(shown(field), /input placeholder/);
      await page.evaluate(() => document.adoptedStyleSheets.pop() !== undefined);
      await field.evaluate((node) => {
        const label = document.createElement("label");
        label.textContent = "عنوان";
        label.dir = "ltr";
        node.before(label);
      });
      await assert.rejects(shown(field), /label.*rtl/);
    } finally {
      await app.close();
    }
  },
);
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

void test("a wait fails on a flaw in the app's own page, and not on a site's", LIMIT, async () => {
  const app = await startApp(freshFolder("shown"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    const field = app.page.getByRole("textbox", { name: "Address" });
    await field.fill(forms.pageUrl("popups"));
    await field.press("Enter");
    await shown(app.page.getByRole("button", { name: "Orchard Lane links" }));
    const site = app.page
      .context()
      .browser()
      ?.contexts()
      .flatMap((context) => context.pages())
      .find((page) => page.url() === forms.pageUrl("popups"));
    assert.ok(site !== undefined, "the tab's page");
    await site.evaluate(plantOffLine);
    await shown(site.locator("#planted"));
    await app.page.evaluate(plantOffLine);
    await assert.rejects(shown(app.page.locator("#planted")), /"Saffron Pay" at .*off one line/);
  } finally {
    await app.close();
  }
});

void test(
  "a wait fails on a control without the hand under the pointer, or one switched off with it",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("shown-cursor"), {
      language: "en",
      appearance: "light",
    });
    try {
      await shown(app.page.locator("[data-screen]"));
      await app.page.evaluate(plantArrowButtons);
      await assert.rejects(shown(app.page.locator("#arrows")), (error: unknown) => {
        const message = error instanceof Error ? error.message : "";
        assert.match(message, /"Orchard Lane" shows the default cursor/);
        assert.match(message, /"Linden Yard" is switched off and shows the pointer cursor/);
        assert.match(message, /"Willow Court" shows the default cursor/);
        assert.match(message, /label "Fern Hollow" shows the default cursor/);
        assert.match(message, /label "Cedar Close" is switched off and shows the pointer cursor/);
        assert.match(message, /label "Rowan Rise" is switched off and shows the pointer cursor/);
        assert.doesNotMatch(message, /"Kestrel Maps"/);
        assert.doesNotMatch(message, /"Birch Row"/);
        assert.doesNotMatch(message, /"Aspen Way"/);
        assert.doesNotMatch(message, /"Hazel Bank"/);
        return true;
      });
    } finally {
      await app.close();
    }
  },
);

void test(
  "a filled button off its column is off it with the pointer on it too",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("shown-pointed"), {
      language: "en",
      appearance: "light",
    });
    try {
      await shown(app.page.locator("[data-screen]"));
      await app.page.evaluate(plantFilledButton);
      const button = app.page.locator("#filled button");
      await button.hover();
      assert.ok(
        await button.evaluate((one) => one.matches(":hover")),
        "the pointer is on the button",
      );
      await assert.rejects(shown(button), /"Saffron Pay" at .*off one line/);
    } finally {
      await app.close();
    }
  },
);

void test("a field is read at rest while the pointer is on the row around it", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-row"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantRowField, "own" as const);
    await app.page.locator("#row span").hover();
    const edge = await app.page
      .locator("#row input")
      .evaluate((field) => getComputedStyle(field).borderTopColor);
    assert.equal(edge, "rgb(0, 0, 0)", "the row's rule darkens the field's edge");
    await assert.rejects(
      shown(app.page.locator("#row")),
      /input "Kestrel"'s edge shows at 1\.\d\d to 1/,
    );
  } finally {
    await app.close();
  }
});

void test(
  "rounded corners count as shown only by what the pointer really draws",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("shown-tiles"), { language: "en", appearance: "light" });
    try {
      await shown(app.page.locator("[data-screen]"));
      await app.page.evaluate(plantHoverTiles);
      await assert.rejects(shown(app.page.locator("#tiles")), (error: unknown) => {
        const flaws = String(error);
        for (const words of ["Orchard", "Kestrel", "Saffron", "Harrow"])
          assert.ok(flaws.includes(`div "${words}" has corners of 10 px`), flaws);
        for (const words of ["Tallbird", "Wrenfield", "Marlow"])
          assert.ok(!flaws.includes(words), flaws);
        return true;
      });
    } finally {
      await app.close();
    }
  },
);

void test("a row that hides a part is still a row of the list it stands in", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-hidden"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantHiddenPart);
    await assert.rejects(shown(app.page.locator("#rows")), (error: unknown) => {
      const flaws = String(error);
      const lost = `div "Kestrel Maps" has no bottom border, where 2 of its 3 siblings have one`;
      assert.ok(flaws.includes(lost), flaws);
      return true;
    });
  } finally {
    await app.close();
  }
});

/** In the page: the rules of every sheet, and of each sheet the page adopted. */
const pageRules = () =>
  [document.styleSheets, document.adoptedStyleSheets].map((sheets) =>
    [...sheets].map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText)),
  );

/** In the page: adopts a sheet of its own, and gives it. */
const adoptSheet = () => {
  const sheet = new CSSStyleSheet();
  sheet.insertRule("#radios { color: inherit; }");
  document.adoptedStyleSheets.push(sheet);
  return sheet;
};

void test("reading the page changes nothing on it, as the focused choice", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-radios"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantRadios);
    const choice = app.page.getByRole("radio", { name: "Kestrel Maps" });
    await choice.check();
    const adopted = await app.page.evaluateHandle(adoptSheet);
    const before = await app.page.evaluate(pageRules);
    await shown(choice);
    assert.equal(await choice.isChecked(), true);
    assert.equal(await choice.evaluate((radio) => radio === document.activeElement), true);
    assert.deepEqual(await app.page.evaluate(pageRules), before);
    assert.equal(
      await adopted.evaluate((sheet) => document.adoptedStyleSheets.at(-1) === sheet),
      true,
    );
  } finally {
    await app.close();
  }
});

void test("a part on the page itself is judged against the page's own ground", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-ground"), { language: "en", appearance: "dark" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantFieldOnPage);
    await shown(app.page.locator("#on-page"));
  } finally {
    await app.close();
  }
});

void test(
  "a button that opens a list is shown by its words, and a field that does by its edge",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("shown-lists"), { language: "en", appearance: "light" });
    try {
      await shown(app.page.locator("[data-screen]"));
      await app.page.evaluate(plantLists);
      await assert.rejects(shown(app.page.locator("#lists")), (error: unknown) => {
        const message = error instanceof Error ? error.message : "";
        assert.match(message, /input "Marlow"'s edge shows at 1\.\d\d to 1/);
        assert.doesNotMatch(message, /"Wrenfield"/);
        return true;
      });
    } finally {
      await app.close();
    }
  },
);

void test("a preview screen that does not show is not drawn", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-undrawn"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantHiddenScreen);
    assert.equal(await app.page.evaluate(drawnWhole, { screen: "kestrel-hidden" }), false);
    await app.page.evaluate(plantUnseenScreens);
    for (const screen of ["kestrel-unseen", "kestrel-faded"])
      assert.equal(await app.page.evaluate(drawnWhole, { screen }), false, screen);
  } finally {
    await app.close();
  }
});

void test("lines that do not show are no lines off their column", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-unseen"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantUnseenOffLine);
    await shown(app.page.locator("#unseen"));
  } finally {
    await app.close();
  }
});

void test("a wait whose page still moves past the wait's limit fails at once", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-slow"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantSlowFade);
    await assert.rejects(
      shown(app.page.locator("#slow"), { timeout: 2000 }),
      /: slow fade runs past/,
    );
    // The slow fade ends here, so only the still one can fail the next wait.
    await app.page.evaluate(() => {
      for (const animation of document.getAnimations()) animation.cancel();
    });
    await app.page.evaluate(plantStillFade);
    await assert.rejects(
      shown(app.page.locator("#still"), { timeout: 2000 }),
      /: still fade runs past/,
    );
    // Playwright reads a limit of 0 as none, which no review can keep to.
    await assert.rejects(shown(app.page.locator("#still"), { timeout: 0 }), /needs a limit/);
  } finally {
    await app.close();
  }
});

void test(
  "a fill on a row that files are dragged over or the keys light is a highlight, and the same fill at rest is an edge",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("shown-lit"), { language: "en", appearance: "light" });
    try {
      await shown(app.page.locator("[data-screen]"));
      await app.page.evaluate(plantLitRow, "" as const);
      await assert.rejects(shown(app.page.locator("#unlit")), /off one line/);
      await app.page.locator("#unlit").evaluate((planted) => planted.remove());
      for (const mark of ["over", "highlighted"] as const) {
        await app.page.evaluate(plantLitRow, mark);
        await shown(app.page.locator(`#lit-${mark}`));
        await app.page.locator(`#lit-${mark}`).evaluate((planted) => planted.remove());
      }
    } finally {
      await app.close();
    }
  },
);

void test("the time the screen took to show counts toward the wait's limit", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-late"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantLateFade);
    // The line shows after 2 s of the 3 s, and its fade needs 2 s, more than the 1 s left.
    await assert.rejects(
      shown(app.page.locator("#late"), { timeout: 3000 }),
      /: late fade runs past the wait's 3000 ms/,
    );
    await app.page.evaluate(plantEndlessFonts);
    await assert.rejects(shown(app.page.locator("#late"), { timeout: 2000 }), /: fonts runs past/);
  } finally {
    await app.close();
  }
});

void test("words are read as far as a clip lets them show", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-clip"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(() => {
      const box = document.createElement("div");
      box.style.cssText =
        "position: fixed; inset: 0 auto auto 0; z-index: 99; line-height: 40px; background: white;";
      for (const words of ["Clip whole", "Clip half", "Clip none"]) {
        const line = document.createElement("div");
        line.textContent = words;
        box.append(line);
      }
      document.body.append(box);
    });
    const read = async () =>
      (await app.page.evaluate(textRuns))
        .filter(({ text }) => text.startsWith("Clip "))
        .map(({ text, boxes }) => ({ text, end: Math.max(...boxes.map((b) => b.y + b.height)) }));
    const [whole, half, none] = await read();
    assert.ok(whole !== undefined && half !== undefined && none !== undefined);
    // The middle line's own middle is at 60 px, half of the box's height.
    await app.page.evaluate(() => {
      const box = document.body.lastElementChild;
      if (box instanceof HTMLElement) box.style.clipPath = "inset(0 0 60px)";
    });
    assert.deepEqual(await read(), [whole, { text: "Clip half", end: 60 }]);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
