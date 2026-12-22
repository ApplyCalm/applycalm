// Modern ATS form fill on a real Chromium tab: playbook-gated reveal button clicks, guarded
// searchable React-Select, W3C ARIA, and Shadow DOM comboboxes, trap/slot/shadow refusal,
// sensitive refusal, real TabOwner abort, stubbed timers, CV upload, and zero POST submissions.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, watchFront } from "./app.ts";
import { atsInHost } from "./tab-host-run.ts";

const neverInFront = watchFront("com.github.Electron");
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const ResultSchema = Schema.Struct({
  pending: Schema.Struct({
    results: Schema.Unknown,
    reused: Schema.Unknown,
    stable: Schema.Unknown,
    miss: Schema.Unknown,
    snapshot: Schema.String,
  }),
  incomplete: Schema.Unknown,
  keyDuringPoll: Schema.Unknown,
  draftReveal: Schema.Unknown,
  unconfirmedReveal: Schema.Unknown,
  testedReveal: Schema.Unknown,
  mutatedReveal: Schema.Unknown,
  first: Schema.Unknown,
  last: Schema.Unknown,
  email: Schema.Unknown,
  draftCombo: Schema.Unknown,
  location: Schema.Unknown,
  missingSearchable: Schema.Unknown,
  lineBreakCombo: Schema.Unknown,
  workAuth: Schema.Unknown,
  missingOption: Schema.Unknown,
  focusOpened: Schema.Unknown,
  arabicTakenOver: Schema.Unknown,
  arabicCityAfterTakeover: Schema.String,
  arabicDebounced: Schema.Unknown,
  industryBank: Schema.Unknown,
  arabicIndustryBank: Schema.Unknown,
  multiNodeMode: Schema.Unknown,
  ariaLabelMode: Schema.Unknown,
  shadowLinkedOk: Schema.Unknown,
  portalOffice: Schema.Unknown,
  readonlyMissing: Schema.Unknown,
  ambiguousPicker: Schema.Unknown,
  duplicateOption: Schema.Unknown,
  trap: Schema.Unknown,
  disguised: Schema.Unknown,
  disguisedAncestor: Schema.Unknown,
  disguisedLabel: Schema.Unknown,
  disguisedUpperRole: Schema.Unknown,
  disguisedShadowInner: Schema.Unknown,
  disguisedShadowOuter: Schema.Unknown,
  disguisedSlottedOpt: Schema.Unknown,
  dynamicSensitive: Schema.Unknown,
  legendSensitive: Schema.Unknown,
  labelledSensitive: Schema.Unknown,
  groupSensitive: Schema.Unknown,
  shadowBankSensitive: Schema.Unknown,
  feffSensitive: Schema.Unknown,
  dialogSensitive: Schema.Unknown,
  alertDialogSensitive: Schema.Unknown,
  figureSensitive: Schema.Unknown,
  cssAfterSensitive: Schema.Unknown,
  childAltSensitive: Schema.Unknown,
  preFillSensitive: Schema.Unknown,
  pairNumSensitive: Schema.Unknown,
  preLegendSensitive: Schema.Unknown,
  preWrapSensitive: Schema.Unknown,
  arBankSensitive: Schema.Unknown,
  enPassSensitive: Schema.Unknown,
  plainBankSensitive: Schema.Unknown,
  lazyBankSensitive: Schema.Unknown,
  blankOption: Schema.Unknown,
  refusedPostCombo: Schema.Unknown,
  sensitive: Schema.Unknown,
  stubbedTimeoutRes: Schema.Unknown,
  outerSubmitBtn: Schema.Unknown,
  labelBtn: Schema.Unknown,
  labelRoleBtn: Schema.Unknown,
  linkBtn: Schema.Unknown,
  innerSubmitBtn: Schema.Unknown,
  iframeBtn: Schema.Unknown,
  checkboxBtn: Schema.Unknown,
  checkboxAncestorBtn: Schema.Unknown,
  prefixedSubmitBtn: Schema.Unknown,
  svgLinkBtn: Schema.Unknown,
  slotSubmitBtn: Schema.Unknown,
  shadowedSubmitBtn: Schema.Unknown,
  shadowedAttrBtn: Schema.Unknown,
  svgBtn: Schema.Unknown,
  uploaded: Schema.Unknown,
  submit: Schema.Unknown,
  multiStepSubmit: Schema.Unknown,
  values: Schema.Struct({
    first: Schema.String,
    last: Schema.String,
    email: Schema.String,
    location: Schema.String,
    locationInput: Schema.String,
    locationExpanded: Schema.NullOr(Schema.String),
    workAuth: Schema.String,
    noticeWindow: Schema.String,
    arabicCity: Schema.String,
    industry: Schema.String,
    arabicIndustry: Schema.String,
    workMode: Schema.String,
    shadowOkValue: Schema.String,
    portalValue: Schema.String,
    preSensInputs: Schema.Number,
    pairNumInputs: Schema.Number,
    preLegendInputs: Schema.Number,
    preWrapInputs: Schema.Number,
    arBankInputs: Schema.Number,
    enPassInputs: Schema.Number,
    lazyBankInputs: Schema.Number,
    blankClicks: Schema.Number,
    mutatedClicks: Schema.Number,
    dupClicks: Schema.Number,
    ambiguousClosed: Schema.Boolean,
    authExpanded: Schema.NullOr(Schema.String),
    hash: Schema.String,
    trapClicks: Schema.Number,
    bankOpened: Schema.Number,
    resume: Schema.String,
  }),
});

function assertAll(items: readonly unknown[], expected: unknown): void {
  for (const item of items) assert.deepEqual(item, expected);
}

function assertSensitiveRefusals(outcome: typeof ResultSchema.Type): void {
  assertAll(
    [
      outcome.dynamicSensitive,
      outcome.legendSensitive,
      outcome.labelledSensitive,
      outcome.groupSensitive,
      outcome.shadowBankSensitive,
      outcome.feffSensitive,
      outcome.dialogSensitive,
      outcome.alertDialogSensitive,
      outcome.figureSensitive,
      outcome.cssAfterSensitive,
      outcome.childAltSensitive,
      outcome.preFillSensitive,
      outcome.pairNumSensitive,
      outcome.preLegendSensitive,
      outcome.preWrapSensitive,
      outcome.arBankSensitive,
      outcome.enPassSensitive,
      outcome.plainBankSensitive,
      outcome.lazyBankSensitive,
      outcome.refusedPostCombo,
      outcome.sensitive,
    ],
    { refused: "sensitive_field" },
  );
}

const offers = (options: readonly string[]) => ({
  refused: "no_such_option",
  options,
  more: false,
});

/** A list with no such option is refused with what it offers. */
function assertOffers(outcome: typeof ResultSchema.Type): void {
  assertAll([outcome.missingSearchable, outcome.stubbedTimeoutRes], offers([]));
  assert.deepEqual(outcome.missingOption, offers(["Yes, authorised", "Requires sponsorship"]));
  assert.deepEqual(outcome.readonlyMissing, offers(["Existing"]));
  assert.deepEqual(outcome.blankOption, offers(["Select...", "Valid"]));
}

function assertRefusals(outcome: typeof ResultSchema.Type): void {
  assertAll(
    [
      outcome.ambiguousPicker,
      outcome.duplicateOption,
      outcome.trap,
      outcome.disguised,
      outcome.disguisedAncestor,
      outcome.disguisedLabel,
      outcome.disguisedUpperRole,
      outcome.disguisedShadowInner,
      outcome.disguisedShadowOuter,
      outcome.disguisedSlottedOpt,
    ],
    { refused: "drawn_list" },
  );
  assertSensitiveRefusals(outcome);
  assertAll(
    [
      outcome.outerSubmitBtn,
      outcome.labelBtn,
      outcome.linkBtn,
      outcome.innerSubmitBtn,
      outcome.iframeBtn,
      outcome.checkboxBtn,
      outcome.checkboxAncestorBtn,
      outcome.slotSubmitBtn,
    ],
    { refused: "acts_elsewhere" },
  );
  assertOffers(outcome);
  assert.deepEqual(outcome.mutatedReveal, { refused: "unknown_element" });
  assert.deepEqual(outcome.lineBreakCombo, { refused: "line_break_in_field" });
  assert.deepEqual(outcome.arabicTakenOver, { refused: "persons_tab" });
  assert.equal(outcome.arabicCityAfterTakeover, "");
  assertAll(
    [
      outcome.labelRoleBtn,
      outcome.shadowedSubmitBtn,
      outcome.shadowedAttrBtn,
      outcome.prefixedSubmitBtn,
      outcome.svgLinkBtn,
      outcome.submit,
      outcome.multiStepSubmit,
    ],
    { handoff: "button_needs_human" },
  );
}

const EXPECTED_VALUES = {
  first: "Rana",
  last: "Haddad",
  email: "rana.haddad@example.com",
  location: "London, UK",
  locationInput: "London, UK",
  locationExpanded: "false",
  workAuth: "yes",
  noticeWindow: "30d",
  arabicCity: "الرياض، السعودية",
  industry: "Bank",
  arabicIndustry: "بنك",
  workMode: "Hybrid",
  shadowOkValue: "Remote",
  portalValue: "Amman",
  preSensInputs: 0,
  pairNumInputs: 0,
  preLegendInputs: 0,
  preWrapInputs: 0,
  arBankInputs: 0,
  enPassInputs: 0,
  lazyBankInputs: 0,
  blankClicks: 0,
  mutatedClicks: 0,
  dupClicks: 0,
  ambiguousClosed: true,
  authExpanded: "false",
  hash: "",
  trapClicks: 0,
  bankOpened: 0,
  resume: "cv.pdf",
};

function assertPendingActions(outcome: typeof ResultSchema.Type) {
  const { pending } = outcome;
  assert.deepEqual(pending.results, [
    { answer: { refused: "persons_tab" }, events: {} },
    { answer: "ended", events: {} },
    { answer: { handoff: "button_needs_human" }, events: {} },
    { answer: { acted: true }, events: { clicked: "yes" } },
    { answer: { refused: "acts_elsewhere" }, events: {} },
  ]);
  assert.deepEqual(outcome.keyDuringPoll, { refused: "persons_tab" });
  assert.deepEqual(outcome.incomplete, { refused: "field_changed" });
  assert.deepEqual(pending.stable, {
    answer: { acted: true },
    shown: "Paris",
    value: "Paris",
    taken: false,
  });
  assert.deepEqual(pending.miss, {
    answer: { refused: "no_such_option", options: ["Paris"], more: false },
    shown: "Paris",
    value: "",
    taken: false,
  });
  assert.deepEqual(pending.reused, {
    answer: { refused: "drawn_list" },
    shown: "Lyon",
    value: "",
    taken: false,
  });
  assert.match(pending.snapshot, /Reference/);
  assert.doesNotMatch(pending.snapshot, /made-up-private-value/);
}

void test(
  "agent reveals a tested-playbook ATS form, fills searchable, ARIA, and shadow comboboxes, refuses traps and sensitive lists, and never submits",
  LIMIT,
  async () => {
    const raw = await atsInHost(freshFolder("ats-fill"), forms.pageUrl("greenhouse-custom"));
    const outcome = Schema.decodeUnknownSync(ResultSchema)(raw);
    assertPendingActions(outcome);
    assert.deepEqual(outcome.draftReveal, { handoff: "button_needs_human" });
    assert.deepEqual(outcome.unconfirmedReveal, { handoff: "site_not_confirmed" });
    assert.deepEqual(outcome.testedReveal, { acted: true });

    assertAll(
      [
        outcome.first,
        outcome.last,
        outcome.email,
        // A list needs no tested playbook.
        outcome.draftCombo,
        outcome.location,
        outcome.workAuth,
        outcome.focusOpened,
        outcome.arabicDebounced,
        outcome.industryBank,
        outcome.arabicIndustryBank,
        outcome.multiNodeMode,
        outcome.ariaLabelMode,
        outcome.shadowLinkedOk,
        outcome.portalOffice,
        outcome.svgBtn,
        outcome.uploaded,
      ],
      { acted: true },
    );
    assertRefusals(outcome);
    assert.deepEqual(outcome.values, EXPECTED_VALUES);
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
    neverInFront();
  },
);
