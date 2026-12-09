// What the message box does while files are dragged over it, by T3 Code's rule
// (`workspaceFileDrop.ts`): only a drag of files marks the box, and only its drop is taken.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dropHandlers } from "../../../src/renderer/workspace/picture-drop.ts";

interface Seen {
  readonly marks: boolean[];
  readonly dropped: string[];
}

function host() {
  const marks: boolean[] = [];
  const dropped: string[] = [];
  const seen: Seen = { marks, dropped };
  return {
    ...seen,
    within: (event: Dragged) => event.inside,
    mark: (on: boolean) => void marks.push(on),
    take: () => void dropped.push("taken"),
  };
}

// Made-up data only (AGENTS.md, rule 8).
function drag(types: readonly string[], inside = false) {
  const seen = { prevented: 0, effect: "none" };
  return {
    seen,
    event: {
      dataTransfer: {
        types,
        get dropEffect() {
          return seen.effect;
        },
        set dropEffect(effect: string) {
          seen.effect = effect;
        },
      },
      // Whether the drag came from, or goes to, another part of the box itself.
      inside,
      preventDefault: () => {
        seen.prevented += 1;
      },
    },
  };
}

type Dragged = ReturnType<typeof drag>["event"];

void test("a drag of files marks the box, shows a copy, and its drop is taken and unmarks it", () => {
  const box = host();
  const handlers = dropHandlers(box);
  const over = drag(["Files"]);
  handlers.onDragEnter(over.event);
  handlers.onDragOver(over.event);
  assert.deepEqual(box.marks, [true, true]);
  assert.equal(over.seen.effect, "copy");
  assert.equal(over.seen.prevented, 2);
  const drop = drag(["Files"]);
  handlers.onDrop(drop.event);
  assert.deepEqual(box.marks, [true, true, false]);
  assert.deepEqual(box.dropped, ["taken"]);
  assert.equal(drop.seen.prevented, 1);
});

void test("a drag of text is the field's own: the box is not marked and its drop is not taken", () => {
  const box = host();
  const handlers = dropHandlers(box);
  const text = drag(["text/plain"]);
  handlers.onDragEnter(text.event);
  handlers.onDragOver(text.event);
  handlers.onDragLeave(text.event);
  handlers.onDrop(text.event);
  assert.deepEqual(box.marks, []);
  assert.deepEqual(box.dropped, []);
  assert.equal(text.seen.prevented, 0);
});

void test("the mark stays while the drag moves between the box's own parts, and goes when it leaves the box", () => {
  const box = host();
  const handlers = dropHandlers(box);
  handlers.onDragEnter(drag(["Files"]).event);
  handlers.onDragLeave(drag(["Files"], true).event);
  handlers.onDragEnter(drag(["Files"], true).event);
  assert.deepEqual(box.marks, [true]);
  handlers.onDragLeave(drag(["Files"]).event);
  assert.deepEqual(box.marks, [true, false]);
});
