// While the agent looks for jobs it may press a control that shows more of the list, and take no
// other act at all, as the owner chose on 2026-12-27 (ARCHITECTURE §4.4).
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Act, submitsForm } from "../../src/guard/act.ts";
import { decideMore, type MoreContext, type MoreControl } from "../../src/guard/more.ts";

const PAGE = "https://jobs.orchard-lane.example/search?q=baker";
const CONTEXT: MoreContext = {
  page: PAGE,
  tab: PAGE,
  sites: [PAGE],
  bySocket: false,
  pressed: 0,
  most: 4,
};
const MORE: MoreControl = {
  role: "button",
  name: "Load more",
  tag: "button",
  type: "button",
  inForm: false,
  inDialog: false,
  off: false,
  visible: true,
  afterList: true,
  labels: [],
  shows: ["Load more"],
};
const { type: _, ...UNTYPED } = MORE;
const NEXT: MoreControl = {
  ...UNTYPED,
  role: "link",
  name: "Next page",
  tag: "a",
  shows: ["Next"],
  leadsTo: `${PAGE}&page=2`,
};
const CLICK: Act = { kind: "click", ref: "e1" };

function verdictOf(control: MoreControl | undefined, more: Partial<MoreContext> = {}, act = CLICK) {
  const decision = decideMore(act, control, { ...CONTEXT, ...more });
  if (decision.verdict === "press") return "press";
  if (decision.verdict === "open") return `open:${decision.address}`;
  return `${decision.verdict}:${decision.reason}`;
}

const ONLY = "refuse:only_shows_more";
const PERSONS = "handoff:button_needs_human";

void test("a button that shows more of the list is pressed however the page builds it", () => {
  for (const control of [
    MORE,
    UNTYPED,
    { ...MORE, tag: "INPUT", type: "Button" },
    { ...UNTYPED, tag: "div" },
    { ...UNTYPED, tag: "span" },
    { ...MORE, shows: ["", "›", "+"] },
    { ...MORE, name: "Load 20 more jobs", shows: ["Load 20 more jobs"] },
  ])
    assert.equal(verdictOf(control), "press", JSON.stringify(control));
});

void test("a link to more of the list is opened by its own address and never pressed", () => {
  assert.equal(verdictOf(NEXT), `open:${PAGE}&page=2`);
  assert.equal(
    verdictOf(NEXT, {
      page: "http://jobs.orchard-lane.example/",
      tab: "http://jobs.orchard-lane.example/",
      sites: ["http://jobs.orchard-lane.example/"],
    }),
    `open:${PAGE}&page=2`,
  );
});

void test("every other act is refused, also on a control that shows more", () => {
  const acts: Act[] = [
    { kind: "type", ref: "e1", text: "baker" },
    { kind: "select", ref: "e1", option: "Baker" },
    { kind: "check", ref: "e1", checked: true },
    { kind: "upload", ref: "e1", path: "/cv.pdf" },
    { kind: "scroll", direction: "down" },
    { kind: "press", ref: "e1", key: "Tab" },
    { kind: "press", ref: "e1", key: "Enter" },
  ];
  for (const act of acts) assert.equal(verdictOf(MORE, {}, act), ONLY, act.kind);
});

// Each line names what the person presses alone, in one language or two.
const OTHERS = [
  "Apply | Easy Apply | Apply now | Save | Save job | Follow | Connect | Message | Submit | Sign in",
  "Next | Continue | Previous page | More | Dismiss | 2 | Page 2 | Load more and apply | Show more, then send",
  "Next page: apply | Apply to more jobs | تقديم | حفظ | متابعة | تواصل | رسالة",
  "Bewerben | Speichern | Folgen | Vernetzen | Nachricht | Solliciteren | Bewaren",
  "Postuler | Enregistrer | Suivre | Se connecter | Postular | Guardar | Seguir | Conectar | Mensaje",
  "Candidatar-se | Salvar | Mensagem | Başvur | Kaydet | Takip et | Откликнуться | Сохранить | Подписаться",
  "応募する | 保存 | フォロー | 申请 | 收藏 | 关注 | 지원하기 | 저장",
].flatMap((line) => line.split(" | "));

void test("a button or a link with any other name is refused", () => {
  for (const name of [...OTHERS, ""])
    for (const control of [MORE, NEXT])
      assert.equal(verdictOf({ ...control, name, shows: [name] }), ONLY, name);
});

void test("a lone Next counts only inside a labelled pager, and a page's number nowhere", () => {
  for (const name of ["Next", "التالي", "Weiter"]) {
    const control = { ...MORE, name, shows: [name] };
    for (const labels of [[], ["Jobs"], ["Application pages"], ["Steps", "Your application"]])
      assert.equal(verdictOf({ ...control, labels }), ONLY, `${name} in ${labels.join()}`);
    for (const labels of [["Pagination"], ["Jobs", "Search results pages"], ["ترقيم الصفحات"]])
      assert.equal(verdictOf({ ...control, labels }), "press", `${name} in ${labels.join()}`);
  }
  // The owner allowed Next page and Load more, and a number goes to any page.
  const numbers = ["2", "12", "٢", "Page 2", "Go to page 3", "Seite 4", "الصفحة 2 من 8"];
  for (const name of [...numbers, "Page", "Apply", "Save", "Previous", "2 days ago", ""])
    for (const control of [MORE, NEXT])
      assert.equal(
        verdictOf({ ...control, name, shows: [name], labels: ["Pagination"] }),
        ONLY,
        name,
      );
});

void test("a name that does not say of what counts only right after a list", () => {
  for (const name of [
    "Load more",
    "Show more",
    "See more",
    "عرض المزيد",
    "Mehr anzeigen",
    "もっと見る",
  ]) {
    const control = { ...MORE, name, shows: [name] };
    assert.equal(verdictOf(control), "press", name);
    assert.equal(verdictOf({ ...control, afterList: false }), ONLY, name);
  }
  for (const name of ["Load more jobs", "Next page", "المزيد من الوظائف", "Mehr Jobs anzeigen"])
    assert.equal(verdictOf({ ...MORE, name, shows: [name], afterList: false }), "press", name);
});

void test("a control the person can't see is refused", () => {
  for (const control of [MORE, NEXT]) assert.equal(verdictOf({ ...control, visible: false }), ONLY);
});

void test("a disguised name is refused", () => {
  const odd = [
    "Load\u200B more",
    "L\u043Ead more",
    "Load more\u202E",
    "\u{1D40B}oad\u2060 more",
    "Load m\u03BFre",
    // Letters in circles, squares and flags, which read as signs.
    "Load more \u{1F150}\u{1F15F}\u{1F15F}\u{1F15B}\u{1F168}",
    "Load more \u{1F170}\u{1F17F}",
    "Load more \u{1F1E6}\u{1F1F5}",
  ];
  for (const name of odd) assert.equal(verdictOf({ ...MORE, name, shows: [] }), ONLY, name);
  assert.equal(
    verdictOf({ ...MORE, name: "Next", shows: ["Next"], labels: ["Pagina\u200Btion"] }),
    ONLY,
    "an odd character in the pager's label",
  );
});

void test("a control that shows the person other words than its name's is refused", () => {
  for (const shows of [
    ["Apply"],
    ["Load more", "Easy Apply"],
    ["Load more\u200B"],
    ["\u{1F150}\u{1F15F}\u{1F15F}\u{1F15B}\u{1F168}"],
    ["\u{1F1E6}\u{1F1F5}\u{1F1F5}\u{1F1F1}\u{1F1FE}"],
    ["حفظ"],
    "unread",
  ] as const)
    for (const control of [MORE, NEXT])
      assert.equal(verdictOf({ ...control, shows }), ONLY, String(shows));
  // An arrow, a page's number and the pager around it say nothing else.
  assert.equal(verdictOf({ ...MORE, shows: ["›", "Next", "2", "Pagination"] }), "press");
});

void test("a control in a dialog, or one that leads to another site, is refused", () => {
  for (const control of [MORE, NEXT]) assert.equal(verdictOf({ ...control, inDialog: true }), ONLY);
  for (const leadsTo of [
    "https://jobs.elsewhere.example/search?page=2",
    "https://orchard-lane.example/search?page=2",
    "https://jobs.orchard-lane.example:8443/search?page=2",
    "http://jobs.orchard-lane.example/search?page=2",
    "mailto:jobs@orchard-lane.example",
  ])
    assert.equal(verdictOf({ ...NEXT, leadsTo }), ONLY, leadsTo);
});

void test("a control in a form, or one that sends its form, is the person's", () => {
  for (const control of [
    { ...MORE, inForm: true },
    { ...UNTYPED, inForm: true },
    { ...UNTYPED, tag: "div", inForm: true },
    { ...NEXT, inForm: true },
    { ...MORE, type: "submit" },
    { ...MORE, tag: "input", type: "submit" },
    { ...MORE, tag: "input", type: "image" },
  ])
    assert.equal(verdictOf(control), PERSONS, JSON.stringify(control));
});

void test("a control whose press cannot be told or held is the person's", () => {
  const { leadsTo: _leadsTo, ...nowhere } = NEXT;
  for (const control of [
    { ...MORE, inList: true },
    { ...MORE, actsElsewhere: true },
    { ...MORE, type: "reset" },
    { ...MORE, tag: "input", type: "file" },
    { ...MORE, role: "menuitem" },
    { ...UNTYPED, tag: "label" },
    { ...UNTYPED, tag: "a" },
    nowhere,
    { ...NEXT, leadsTo: PAGE },
    { ...NEXT, leadsTo: `${PAGE}#more` },
  ])
    assert.equal(verdictOf(control), PERSONS, JSON.stringify(control));
  // A link a script follows is as one to the page it is on.
  for (const leadsTo of ["javascript:more()", "JavaScript:void 0"])
    assert.equal(verdictOf({ ...NEXT, leadsTo }), PERSONS, leadsTo);
  assert.equal(verdictOf(MORE, { bySocket: true }), PERSONS);
});

void test("nothing is pressed off the site the person asked to read, or on a missing element", () => {
  for (const control of [MORE, NEXT]) {
    assert.equal(verdictOf(control, { sites: [] }), "handoff:site_not_confirmed");
    assert.equal(
      verdictOf(control, { sites: ["https://jobs.elsewhere.example/"] }),
      "handoff:site_not_confirmed",
    );
  }
  // A listed list in a frame of a page that is not listed, and the other way round.
  for (const more of [
    { tab: "https://jobs.elsewhere.example/" },
    { page: "https://jobs.elsewhere.example/" },
  ])
    assert.equal(verdictOf(MORE, more), "handoff:site_not_confirmed", JSON.stringify(more));
  assert.equal(verdictOf(undefined), "refuse:unknown_element");
});

void test("a control the page switched off shows nothing more", () => {
  for (const control of [MORE, NEXT])
    assert.equal(verdictOf({ ...control, off: true }), "refuse:nothing_more");
});

void test("the presses end at the caller's limit, and at 40 whatever the caller says", () => {
  const ENOUGH = "refuse:enough_shown";
  assert.equal(verdictOf(MORE, { pressed: 3 }), "press");
  assert.equal(verdictOf(MORE, { pressed: 4 }), ENOUGH);
  assert.equal(verdictOf(NEXT, { pressed: 4 }), ENOUGH);
  assert.equal(verdictOf(MORE, { pressed: 39, most: Infinity }), "press");
  assert.equal(verdictOf(MORE, { pressed: 40, most: Infinity }), ENOUGH);
  for (const most of [0, -1, Number.NaN]) assert.equal(verdictOf(MORE, { most }), ENOUGH);
});

void test("no mix of a role, a shape, a name and a place lets another control through", () => {
  const roles = ["button", "link", "textbox", "checkbox", "menuitem", "generic"];
  const tags = ["button", "input", "a", "div", "label", "area", "iframe", "summary"];
  const types = [undefined, "button", "submit", "reset", "image", "file"];
  const shapes = tags.flatMap((tag) =>
    types.map((type) => (type === undefined ? { tag } : { tag, type })),
  );
  const shown = ["Load more", "Next page", "Next"];
  const names = [...shown, "3", "Apply", "Easy Apply", "Save", "Submit", ""];
  const places = [undefined, `${PAGE}&page=2`, "https://jobs.elsewhere.example/"].flatMap(
    (leadsTo) =>
      [false, true].flatMap((inForm) =>
        [false, true].map((inDialog) => ({
          inForm,
          inDialog,
          ...(leadsTo === undefined ? {} : { leadsTo }),
        })),
      ),
  );
  const labels = ["Pagination"];
  const controls: MoreControl[] = roles.flatMap((role) =>
    shapes.flatMap((shape) =>
      names.flatMap((name) =>
        places.map((place) => ({
          role,
          ...shape,
          name,
          ...place,
          shows: [name],
          labels,
          off: false,
          visible: true,
          afterList: true,
        })),
      ),
    ),
  );
  assert.ok(controls.length > 5000, `only ${controls.length} were tried`);
  for (const control of controls) {
    const said = verdictOf(control);
    if (said !== "press" && !said.startsWith("open:")) continue;
    const told = JSON.stringify(control);
    const { role, tag, type, name, inForm, inDialog, leadsTo = "" } = control;
    assert.ok(shown.includes(name) && !inForm && !inDialog, told);
    assert.ok(!leadsTo.includes("elsewhere"), told);
    assert.equal(said, role === "link" ? `open:${leadsTo}` : "press", told);
    const own = tag === "input" ? type === "button" : ["button", "div", "span"].includes(tag);
    const plain = own && !submitsForm(control) && !(tag === "button" && type === "reset");
    assert.ok(role === "link" || (role === "button" && plain), told);
  }
});
