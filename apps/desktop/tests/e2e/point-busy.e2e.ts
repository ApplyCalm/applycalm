// A person who points at a form's Submit while the agent works in it sends nothing, on a page that
// really sends: their press never reaches the page, and one that did would count for no form.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { pointBusyInHost } from "./tab-host-run.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

void test("a press meant to point never sends the form, whenever it comes", LIMIT, async () => {
  const result = await pointBusyInHost(freshFolder("point-busy"), forms.pageUrl("point-at"));
  const nothing = { mouse: [], enters: 0 };
  const moved = { application: "7", session: 4, kind: "ended", why: "moved" };
  assert.deepEqual(result, {
    typing: {
      began: true,
      many: true,
      // The agent's own click on "No" is all the page heard of a mouse, and none of its keys Enter.
      heard: {
        mouse: ["mouseover", "mousemove", "mousedown", "mouseup", "click", "click"],
        enters: 0,
      },
      whole: true,
      answer: "no",
    },
    buttons: { picks: 1, heard: [] },
    hidden: { answer: "no", said: [] },
    waits: {
      waiting: nothing,
      began: false,
      // Their press may be on its way as it ends by itself, so the page rests a moment.
      free: true,
      again: false,
      told: [moved],
      // Whoever hears of each begin and end, as the person's phone does, finds that they point.
      turned: [true, true],
      rests: [true, true, true, false],
      points: [true, false],
    },
    // The key goes on, goes up and is pressed anew, half a second after the pointing ended.
    keys: {
      enter: [true, true, true, false, false],
      escape: [true, true, true, false, false],
    },
    reached: { pointed: 1, acting: 1, earlier: 1, alone: 0 },
  });
  const posted = forms.requests.filter(({ method }) => method === "POST");
  assert.equal(posted.length, 1, "only the press made with no pointing and no act sent the form");
});

void test("the app never came to the front while the tests ran", neverInFront);
