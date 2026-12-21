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
  draftReveal: Schema.Unknown,
  unconfirmedReveal: Schema.Unknown,
  testedReveal: Schema.Unknown,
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
  readonlyMissing: Schema.Unknown,
  ambiguousPicker: Schema.Unknown,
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
  childAltSensitive: Schema.Unknown,
  preFillSensitive: Schema.Unknown,
  sensitive: Schema.Unknown,
  stubbedTimeoutRes: Schema.Unknown,
  outerSubmitBtn: Schema.Unknown,
  labelBtn: Schema.Unknown,
  labelRoleBtn: Schema.Unknown,
  linkBtn: Schema.Unknown,
  innerSubmitBtn: Schema.Unknown,
  slotSubmitBtn: Schema.Unknown,
  shadowedSubmitBtn: Schema.Unknown,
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
    preSensInputs: Schema.Number,
    authExpanded: Schema.NullOr(Schema.String),
    hash: Schema.String,
    trapClicks: Schema.Number,
    bankOpened: Schema.Number,
    resume: Schema.String,
  }),
});

function assertRefusals(outcome: typeof ResultSchema.Type): void {
  for (const refused of [
    outcome.draftCombo,
    outcome.ambiguousPicker,
    outcome.trap,
    outcome.disguised,
    outcome.disguisedAncestor,
    outcome.disguisedLabel,
    outcome.disguisedUpperRole,
    outcome.disguisedShadowInner,
    outcome.disguisedShadowOuter,
    outcome.disguisedSlottedOpt,
  ]) {
    assert.deepEqual(refused, { refused: "drawn_list" });
  }
  for (const sensitive of [
    outcome.dynamicSensitive,
    outcome.legendSensitive,
    outcome.labelledSensitive,
    outcome.groupSensitive,
    outcome.shadowBankSensitive,
    outcome.feffSensitive,
    outcome.dialogSensitive,
    outcome.childAltSensitive,
    outcome.preFillSensitive,
    outcome.sensitive,
  ]) {
    assert.deepEqual(sensitive, { refused: "sensitive_field" });
  }
  for (const disguisedBtn of [
    outcome.outerSubmitBtn,
    outcome.labelBtn,
    outcome.linkBtn,
    outcome.innerSubmitBtn,
    outcome.slotSubmitBtn,
  ]) {
    assert.deepEqual(disguisedBtn, { refused: "acts_elsewhere" });
  }
  for (const missing of [
    outcome.missingSearchable,
    outcome.missingOption,
    outcome.readonlyMissing,
    outcome.stubbedTimeoutRes,
  ]) {
    assert.deepEqual(missing, { refused: "no_such_option" });
  }
  assert.deepEqual(outcome.lineBreakCombo, { refused: "line_break_in_field" });
  assert.deepEqual(outcome.arabicTakenOver, { refused: "persons_tab" });
  assert.equal(outcome.arabicCityAfterTakeover, "");
  for (const human of [
    outcome.labelRoleBtn,
    outcome.shadowedSubmitBtn,
    outcome.submit,
    outcome.multiStepSubmit,
  ]) {
    assert.deepEqual(human, { handoff: "button_needs_human" });
  }
}

void test(
  "agent reveals a tested-playbook ATS form, fills searchable, ARIA, and shadow comboboxes, refuses traps and sensitive lists, and never submits",
  LIMIT,
  async () => {
    const raw = await atsInHost(freshFolder("ats-fill"), forms.pageUrl("greenhouse-custom"));
    const outcome = Schema.decodeUnknownSync(ResultSchema)(raw);

    assert.deepEqual(outcome.draftReveal, { handoff: "button_needs_human" });
    assert.deepEqual(outcome.unconfirmedReveal, { handoff: "site_not_confirmed" });
    assert.deepEqual(outcome.testedReveal, { acted: true });

    for (const step of [
      outcome.first,
      outcome.last,
      outcome.email,
      outcome.location,
      outcome.workAuth,
      outcome.focusOpened,
      outcome.arabicDebounced,
      outcome.industryBank,
      outcome.arabicIndustryBank,
      outcome.multiNodeMode,
      outcome.ariaLabelMode,
      outcome.shadowLinkedOk,
      outcome.svgBtn,
      outcome.uploaded,
    ]) {
      assert.deepEqual(step, { acted: true });
    }
    assertRefusals(outcome);
    assert.deepEqual(outcome.values, {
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
      preSensInputs: 0,
      authExpanded: "false",
      hash: "",
      trapClicks: 0,
      bankOpened: 0,
      resume: "cv.pdf",
    });
    assert.deepEqual(
      forms.requests.filter((request) => request.submit),
      [],
    );
    neverInFront();
  },
);
