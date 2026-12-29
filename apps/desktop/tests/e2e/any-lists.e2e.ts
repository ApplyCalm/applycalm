// Drawn lists an employer's page may draw in ways of its own, on a real Chromium tab: one whose
// parts say no role, one with several picks, and one in shadow roots whose site answers late. A
// pick counts once the page shows it, and one that did not hold never stays.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT } from "./app.ts";
import { actsInHost } from "./tab-host-run.ts";

const forms = await startFormServer();
after(() => forms.close());

const select = (name: string, option: string) => ({
  kind: "select" as const,
  role: "combobox",
  name,
  option,
});
const type = (name: string, text: string) => ({
  kind: "type" as const,
  role: "combobox",
  name,
  text,
});
const ACTED = { acted: true };
/** The page tried to send its form after the pick, so what it sent waits for the person. */
const POSTED = { handoff: "button_needs_human", pagePosted: true };

/** The answers the page holds at the end, with no list left open. */
const KEPT = {
  days: ["Monday", "Friday"],
  town: "المنامة",
  languages: ["العربية", "English"],
  after: ["Wait"],
  branch: [],
  season: "Summer",
  level: "Diploma",
  course: "Grafting",
  pledge: "Choose",
  agreed: false,
  motto: "",
  shift: "",
  team: "",
  code: "+98",
  tool: "Rake",
  city: "Harbour, Testland",
  heard: "Orchard Jobs",
  post: "Support engineer",
  area: "Hill side",
  open: [],
};

const DAYS = "Which days can you work?";
const STEPS = [
  select(DAYS, "Sunday"),
  select(DAYS, "Monday"),
  select(DAYS, "Friday"),
  select("Town", "Harbour"),
  select("Town", "المنامة"),
  select("Shift", "Night shift"),
  select("Team", "Orchard team"),
  select("Country code", "Otherland +98"),
  select("Best tool", "Rake"),
  select("Floor", "Cellar"),
  select("Nearest city", "Harbour, Testland"),
  select("How did you hear about us?", "Job site"),
  select("How did you hear about us?", "Orchard Jobs"),
  select("Languages", "العربية"),
  select("Languages", "English"),
  select("What next?", "Submit application"),
  select("What next?", "Call me"),
  select("What next?", "Wait"),
  select("How did you hear about us?", "Our own site"),
  select("Branch", "Hill branch"),
  select("Season", "Summer"),
  select("Level", "Doctor"),
  select("Level", "Diploma"),
  select("Course", "Budding"),
  select("Course", "Grafting"),
  select("Pledge", "Weed daily"),
  select("Motto", "Grow"),
  select("Post you want", "Support engineer"),
  type("Post you want", "Support engineer"),
  select("Area", "Hill side"),
  type("Area", "Hill side"),
  select("Office", "Gardener"),
  select("Paper", "Blue"),
  select("Crew", "Hill crew"),
  select("Bed", "Herb bed"),
];

void test(
  "a list is chosen in by its page's own marks, and a pick is read back",
  LIMIT,
  async () => {
    const { answers, kept } = await actsInHost(
      freshFolder("any-lists"),
      forms.pageUrl("any-lists"),
      STEPS,
    );
    assert.deepEqual(answers, [
      { refused: "no_such_option", options: ["Monday", "Wednesday", "Friday"], more: false },
      ACTED,
      ACTED,
      { refused: "no_such_option", options: ["Harbour Town", "Harbour Hill"], more: false },
      ACTED,
      // The page put another option in the field than the one pressed.
      { refused: "answer_not_kept" },
      // The page did nothing with the press.
      { refused: "answer_not_kept" },
      ACTED,
      ACTED,
      // It opened empty, and drew its options a moment later.
      { refused: "no_such_option", options: ["Ground floor", "First floor"], more: false },
      ACTED,
      // The press opened a second list in place of the first, so the pick is one of its options.
      { refused: "answer_not_kept", options: ["Harbour Jobs", "Orchard Jobs"], more: false },
      ACTED,
      // A press would take a picked option out of a list with several picks.
      ACTED,
      ACTED,
      // An item that names sending, and one that holds a button.
      { refused: "drawn_list" },
      { refused: "drawn_list" },
      POSTED,
      // The press opened a second list, and its page sent the form with it.
      { ...POSTED, kept: false },
      // The list its field names stood on the page before the field opened.
      { refused: "drawn_list" },
      // The arrow key alone would pick the first option.
      ACTED,
      // The arrow key picks there with Alt too, so the space opens it, and a miss changes nothing.
      { refused: "no_such_option", options: ["Choose", "School", "Diploma"], more: false },
      ACTED,
      // A press in the label of a native list only gives that list the focus.
      { refused: "no_such_option", options: ["Choose", "Pruning", "Grafting"], more: false },
      ACTED,
      // A press in the label of a box would tick it.
      { refused: "drawn_list" },
      { refused: "drawn_list" },
      // The browser only suggests there.
      { refused: "only_suggests" },
      ACTED,
      { refused: "only_suggests" },
      ACTED,
      // It takes no typing.
      { refused: "drawn_list" },
      // The list of its own that the field names asks for a passport number.
      { refused: "sensitive_field" },
      // It says that it opens a list of its own, and shows none.
      { refused: "drawn_list" },
      { refused: "field_changed" },
    ]);
    assert.deepEqual(kept, KEPT);
    // An option of a list whose parts say no role sends the form by its script, which is held.
    assert.deepEqual(
      forms.requests.filter(({ submit }) => submit),
      [],
    );
  },
);
