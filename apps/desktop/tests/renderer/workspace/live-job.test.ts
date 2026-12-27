import assert from "node:assert/strict";
import { test } from "node:test";
import type { FeedEvent, JobRun, JobView } from "../../../src/shared/job.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { view as fillView, type Wrote } from "./fill-view.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINK = "https://kestrelmaps.example/careers/frontend-maps";
const FORM = "https://apply.workable.example/kestrel-maps/j/frontend-maps";
const SHOWN_FORM = "apply.workable.example/kestrel-maps/j/frontend-maps";
const HOST = "apply.workable.example";
const NEW = "New application";
const WORDS = { newApplication: NEW, language: "en" } as const;
const at = (second: number) => `2026-12-03T09:20:${String(second).padStart(2, "0")}.000Z`;
const NOW = new Date(at(30));

const unread: JobView["application"] = {
  id: "7",
  company: null,
  role: null,
  location: null,
  sourceUrl: LINK,
  route: null,
  status: "inProgress",
  changedAt: at(0),
  postingClosedAt: null,
};
const view = (
  runs: readonly JobRun[],
  working = false,
  application = unread,
  wrote: Wrote = [],
): JobView => ({ ...fillView(runs, { working, fillDue: false, wrote }), application });
const run = (events: readonly FeedEvent[], state: JobRun["state"] = "ended"): JobRun => ({
  id: 1,
  state,
  startedAt: at(0),
  endedAt: state === "working" ? null : at(25),
  events,
});
const opened: FeedEvent = {
  kind: "step",
  step: "openedJob",
  detail: "kestrelmaps.example/careers/frontend-maps",
  at: at(6),
};
const ask: FeedEvent = { kind: "site", address: FORM, domain: HOST, at: at(20) };
const frame: FeedEvent = { ...ask, domain: "forms.example", framed: true, at: at(24) };
const sent = { kind: "person", at: new Date(at(0)), text: LINK };

void test("a run at work before it read the job is a new application, with the link sent first", () => {
  const shown = applicationOf(view([run([opened], "working")], true), WORDS, NOW);
  assert.deepEqual([shown.role, shown.company, shown.route], [NEW, "", undefined]);
  assert.deepEqual([shown.agentDriving, shown.agentReads], [true, true]);
  assert.deepEqual(shown.feed, [
    sent,
    {
      kind: "run",
      at: new Date(at(0)),
      seconds: 30,
      live: true,
      steps: [
        {
          at: new Date(at(6)),
          step: "openedJob",
          detail: "kestrelmaps.example/careers/frontend-maps",
        },
      ],
    },
  ]);
});

void test("a site ask waits on the person, with the address's host and path and its host", () => {
  const waiting = applicationOf(view([run([opened, ask])]), WORDS, NOW);
  assert.deepEqual([waiting.waiting, waiting.site, waiting.siteConfirmed], ["site", HOST, false]);
  assert.deepEqual(waiting.feed.at(-1), {
    kind: "site",
    at: new Date(at(20)),
    address: SHOWN_FORM,
    domain: HOST,
  });
});

void test("an application that is applied asks about its site no more", () => {
  const waits = view([run([opened, ask])]);
  const sentIn = { ...waits, application: { ...waits.application, status: "applied" as const } };
  const { feed, site, waiting } = applicationOf(sentIn, WORDS, NOW);
  assert.deepEqual(
    feed.map(({ kind }) => kind),
    ["person", "run"],
  );
  assert.deepEqual([site, waiting], [undefined, undefined]);
});

void test("the person's answer folds the card into one line, and only a yes keeps the site", () => {
  const answer = (confirmed: boolean): FeedEvent => ({ kind: "siteAnswer", confirmed, at: at(22) });
  const refused = applicationOf(view([run([opened, ask, answer(false)])]), WORDS, NOW);
  assert.deepEqual([refused.waiting, refused.site], [undefined, undefined]);
  assert.deepEqual(refused.feed.at(-1), {
    kind: "site",
    at: new Date(at(20)),
    address: SHOWN_FORM,
    domain: HOST,
    answer: "no",
  });
  const yes = applicationOf(view([run([opened, ask, answer(true)])]), WORDS, NOW);
  const inside = applicationOf(view([run([opened, ask, answer(true), frame])]), WORDS, NOW);
  assert.deepEqual([yes.site, yes.siteConfirmed, inside.waiting], [HOST, true, "frameSite"]);
});

void test("the question about another provider shows only while it is the last word", () => {
  const asks: FeedEvent = { kind: "provider", provider: "https://llm.example/v1", at: at(1) };
  const first = run([asks], "failed");
  const waiting = applicationOf(view([first]), WORDS, NOW);
  assert.deepEqual(waiting.feed.at(-1), {
    kind: "provider",
    at: new Date(at(1)),
    provider: "https://llm.example/v1",
  });
  const answered = applicationOf(view([first, run([], "working")], true), WORDS, NOW);
  assert.equal(
    answered.feed.some((item) => item.kind === "provider"),
    false,
  );
});

void test("a file the person downloads after the provider question leaves the question showing", () => {
  const asks: FeedEvent = { kind: "provider", provider: "https://llm.example/v1", at: at(1) };
  const saved: FeedEvent = { kind: "download", file: "benefits.pdf", kept: true, at: at(9) };
  const waiting = applicationOf(view([run([asks, saved], "failed")]), WORDS, NOW);
  assert.ok(waiting.feed.some((item) => item.kind === "provider"));
});

void test("a file the tab downloaded shows in the feed, kept or not and why, after the run's line", () => {
  const saved: FeedEvent = { kind: "download", file: "benefits.pdf", kept: true, at: at(9) };
  const lost: FeedEvent = { kind: "download", file: "handbook.pdf", kept: false, at: at(12) };
  const large: FeedEvent = { ...lost, file: "video.mp4", why: "tooLarge", at: at(15) };
  const shown = applicationOf(view([run([opened, saved, lost, large])]), WORDS, NOW);
  assert.deepEqual(shown.feed.slice(-3), [
    { kind: "download", at: new Date(at(9)), file: "benefits.pdf", kept: true },
    { kind: "download", at: new Date(at(12)), file: "handbook.pdf", kept: false },
    { kind: "download", at: new Date(at(15)), file: "video.mp4", kept: false, why: "tooLarge" },
  ]);
  assert.equal(shown.feed.at(-4)?.kind, "run");
});

void test("a job the agent read shows its role, company, place and route", () => {
  const read: JobView["application"] = {
    ...unread,
    company: "Kestrel Maps",
    role: "Frontend Engineer, Maps",
    location: "Lisbon or remote",
    route: "site",
  };
  const shown = applicationOf(view([], false, read), WORDS, NOW);
  assert.deepEqual(
    [shown.role, shown.company, shown.location, shown.route],
    ["Frontend Engineer, Maps", "Kestrel Maps", "Lisbon or remote", "site"],
  );
  assert.deepEqual(shown.feed, [sent]);
});

const FIT = { strengths: ["Five years of map front ends"], gaps: ["No Vue 3"] };
const CVS: JobView["cvs"] = [
  { id: "3", name: "Maps", language: "en", title: "Frontend engineer" },
  { id: "4", name: "دعم", language: "ar", title: "مهندسة دعم" },
];
const both = (text: string) => ({ en: text, ar: text });
const proposed: FeedEvent = { kind: "fit", cv: 4, reasons: ["It leads with maps"], at: at(24) };
const withFit = (
  runs: readonly JobRun[],
  status: JobView["application"]["status"] = "inProgress",
) => ({ ...view(runs, false, { ...unread, status }), fit: FIT, cvs: CVS }) satisfies JobView;

void test("a proposed CV shows on the fit card with the job's fit and every CV, and waits", () => {
  const shown = applicationOf(withFit([run([opened, proposed])]), WORDS, NOW);
  assert.equal(shown.waiting, "fit");
  assert.deepEqual(shown.feed.at(-1), {
    kind: "fit",
    at: new Date(at(24)),
    cv: "4",
    reasons: [both("It leads with maps")],
    strengths: [both("Five years of map front ends")],
    gaps: [both("No Vue 3")],
    cvs: [
      { id: "3", name: "Maps", language: "en", headline: "Frontend engineer" },
      { id: "4", name: "دعم", language: "ar", headline: "مهندسة دعم" },
    ],
    language: "en",
    chosen: false,
  });
});

void test("the person's choice names the CV they kept, and Skip settles the card with none", () => {
  const choice: FeedEvent = { kind: "cvChoice", cv: 3, at: at(26) };
  const chose = applicationOf(withFit([run([proposed, choice])]), WORDS, NOW);
  assert.equal(chose.waiting, undefined);
  const card = chose.feed.at(-1);
  assert.deepEqual(card?.kind === "fit" && [card.cv, card.chosen, card.skipped], [
    "3",
    true,
    undefined,
  ]);
  const skip: FeedEvent = { kind: "skip", at: at(26) };
  // Skip moves the application to Archived.
  const skipped = applicationOf(withFit([run([proposed, skip])], "archived"), WORDS, NOW);
  assert.equal(skipped.waiting, undefined);
  const last = skipped.feed.at(-1);
  assert.deepEqual(last?.kind === "fit" && [last.cv, last.chosen, last.skipped], [
    "4",
    false,
    true,
  ]);
});

void test("a skipped card waits again once the person moved the application back into work", () => {
  const skip: FeedEvent = { kind: "skip", at: at(26) };
  const back = applicationOf(withFit([run([proposed, skip])]), WORDS, NOW);
  assert.equal(back.waiting, "fit");
  const card = back.feed.at(-1);
  assert.deepEqual(card?.kind === "fit" && [card.chosen, card.skipped, card.reopened], [
    false,
    undefined,
    true,
  ]);
  const choice: FeedEvent = { kind: "cvChoice", cv: 3, at: at(28) };
  const chose = applicationOf(withFit([run([proposed, skip, choice])]), WORDS, NOW);
  // Each line of the card says what the person did, so the line of the move back stays.
  assert.deepEqual(chose.feed.at(-1), { ...card, cv: "3", chosen: true });
  assert.equal(chose.waiting, undefined);
  const again: FeedEvent = { kind: "skip", at: at(28) };
  const twice = applicationOf(withFit([run([proposed, skip, again])], "archived"), WORDS, NOW);
  assert.deepEqual(twice.feed.at(-1), { ...card, skipped: true });
});

void test("a skipped card waits no more once its posting closed, though the person moved it back", () => {
  const skip: FeedEvent = { kind: "skip", at: at(26) };
  const application = { ...unread, postingClosedAt: at(27) };
  const back = applicationOf({ ...withFit([run([proposed, skip])]), application }, WORDS, NOW);
  assert.equal(back.waiting, undefined);
  const card = back.feed.findLast((item) => item.kind === "fit");
  assert.deepEqual(card?.kind === "fit" && [card.skipped, card.reopened], [true, undefined]);
});

void test("with no CV to propose, the feed says so, with Try again", () => {
  const none: FeedEvent = { kind: "noCv", at: at(27) };
  const shown = applicationOf(view([run([opened, none])]), WORDS, NOW);
  assert.deepEqual(shown.feed.at(-1), {
    kind: "ended",
    at: new Date(at(27)),
    reason: "noCv",
  });
});

const SUMMARY = "Frontend engineer who builds the map renderers couriers read.";
const BULLET = "Built the WebGL map renderer couriers read in 12 cities.";
const WAS = "Built the map renderer couriers use in 12 cities.";
const ROLE = "Lumen Atlas · Frontend engineer";
const BOTH = [ROLE, "Lumen Atlas · Maps"];
const TAILORED: JobView["tailored"] = {
  language: "en",
  name: "Rana Example",
  headline: "Map front-end engineer",
  sections: [
    {
      heading: "Summary",
      lines: [{ text: SUMMARY, change: { index: 0, kind: "added", sources: [ROLE] } }],
    },
    {
      heading: `${ROLE} · 2021 to now`,
      lines: [
        { text: BULLET, was: WAS, change: { index: 2, kind: "rewritten", sources: BOTH } },
        { text: "Led the design system." },
        { text: "Ran the weekly demo.", change: { index: 3, kind: "removed", sources: [ROLE] } },
      ],
    },
  ],
};
const choice: FeedEvent = { kind: "cvChoice", cv: 3, at: at(26) };
const tailor: FeedEvent = { kind: "tailor", cv: 3, patches: [], at: at(28) };
const tailoredRuns = (last: readonly FeedEvent[]): JobView => ({
  ...withFit([run([proposed, choice]), run([tailor, ...last])]),
  tailored: TAILORED,
});
const cardOf = (shown: ReturnType<typeof applicationOf>) =>
  shown.feed.findLast((item) => item.kind === "cv");

void test("a tailoring's changes show on the CV card, each kept until the person drops it, and wait on them", () => {
  const shown = applicationOf(tailoredRuns([]), WORDS, NOW);
  assert.equal(shown.waiting, "cvChanges");
  const line = shown.feed.at(-2);
  assert.deepEqual(line?.kind === "run" && line.steps, [{ at: new Date(at(28)), step: "wroteCv" }]);
  assert.deepEqual(cardOf(shown), {
    kind: "cv",
    at: new Date(at(28)),
    language: "en",
    name: "Rana Example",
    headline: "Map front-end engineer",
    sections: [
      {
        heading: "Summary",
        lines: [{ text: SUMMARY, change: { kind: "added", index: 0, source: ROLE, kept: true } }],
      },
      {
        heading: `${ROLE} · 2021 to now`,
        lines: [
          {
            text: BULLET,
            was: WAS,
            change: {
              kind: "rewritten",
              index: 2,
              source: `${ROLE} and Lumen Atlas · Maps`,
              kept: true,
            },
          },
          { text: "Led the design system." },
          {
            text: "Ran the weekly demo.",
            change: { kind: "removed", index: 3, source: ROLE, kept: true },
          },
        ],
      },
    ],
  });
});

void test("a card saved before a change named its kind reads as it did: added with no line before it, else rewritten", () => {
  const change = { index: 0, sources: [ROLE] };
  const lines = [
    { text: SUMMARY, change },
    { text: BULLET, was: WAS, change },
  ];
  const saved = { language: "en", name: "", headline: "", sections: [{ heading: "", lines }] };
  const card = cardOf(applicationOf({ ...tailoredRuns([]), tailored: saved }, WORDS, NOW));
  const kinds = card?.kind === "cv" ? card.sections[0]?.lines.map((line) => line.change?.kind) : [];
  assert.deepEqual(kinds, ["added", "rewritten"]);
});

void test("the person's approval marks each change kept or dropped, with its time, and the run saved the PDF", () => {
  const approved: FeedEvent = { kind: "tailorApproved", kept: [2], file: "resume.pdf", at: at(29) };
  const shown = applicationOf(tailoredRuns([approved]), WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  const card = cardOf(shown);
  assert.equal(card?.kind === "cv" && card.approvedAt?.toISOString(), at(29));
  const kept = card?.kind === "cv" ? card.sections.flatMap((section) => section.lines) : [];
  assert.deepEqual(
    kept.map((line) => line.change?.kept),
    [false, true, undefined, false],
  );
  const line = shown.feed.findLast((item) => item.kind === "run");
  assert.deepEqual(line?.kind === "run" && line.steps.at(-1), {
    at: new Date(at(29)),
    step: "savedPdf",
    detail: "resume.pdf",
  });
});

void test("the person's messages show at their time: after the runs that started before, before the runs after", () => {
  const first = run([ask]);
  const second: JobRun = { id: 2, state: "ended", startedAt: at(27), endedAt: at(29), events: [] };
  const messages = [
    { text: "Lead with the map work, please.", sentAt: at(26) },
    { text: "اذكر خبرتي في الخرائط أولًا.", sentAt: at(28) },
  ];
  const shown = applicationOf(view([first, second], false, unread, messages), WORDS, NOW);
  assert.deepEqual(
    shown.feed.map((item) => (item.kind === "person" ? item.text : item.kind)),
    [LINK, "run", "site", messages[0]?.text, "run", messages[1]?.text],
  );
  assert.deepEqual(
    shown.feed.filter((item) => item.kind === "person").map((item) => item.at),
    [new Date(at(0)), new Date(at(26)), new Date(at(28))],
  );
});

void test("a message sent before a run's later events, as the no-CV note after a yes, shows above them", () => {
  const yes: FeedEvent = { kind: "siteAnswer", confirmed: true, at: at(27) };
  const none: FeedEvent = { kind: "noCv", at: at(28) };
  const messages = [{ text: "Lead with the map work, please.", sentAt: at(26) }];
  const shown = applicationOf(view([run([ask, yes, none])], false, unread, messages), WORDS, NOW);
  assert.deepEqual(
    shown.feed.map((item) => (item.kind === "person" ? item.text : item.kind)),
    [LINK, "run", "site", messages[0]?.text, "ended"],
  );
});

void test("a posting closed before the person applied ends the feed with its closing, which its stopped turn leaves to it", () => {
  const stopped: FeedEvent = { kind: "ended", reason: "postingClosed", at: at(25) };
  const closed = { ...unread, postingClosedAt: at(24) };
  const messages = [{ text: "Is the job open again?", sentAt: at(28) }];
  const shown = applicationOf(view([run([ask, stopped])], false, closed, messages), WORDS, NOW);
  assert.deepEqual(shown.postingClosed, new Date(at(24)));
  assert.deepEqual(
    shown.feed.map((item) => (item.kind === "person" ? item.text : item.kind)),
    [LINK, "run", "site", "closed", messages[0]?.text],
  );
  assert.deepEqual(shown.feed.at(-2), { kind: "closed", at: new Date(at(24)) });
  const applied = { ...closed, status: "applied" as const };
  assert.ok(
    !applicationOf(view([run([ask])], false, applied), WORDS, NOW).feed.some(
      (item) => item.kind === "closed",
    ),
  );
});

void test("a message sent after the closing comes after it, though the stopped turn ended later", () => {
  const stopped: FeedEvent = { kind: "ended", reason: "postingClosed", at: at(26) };
  const closed = { ...unread, postingClosedAt: at(24) };
  const messages = [
    { text: "Before it closed", sentAt: at(23) },
    { text: "After it closed", sentAt: at(25) },
  ];
  const shown = applicationOf(view([run([ask, stopped])], false, closed, messages), WORDS, NOW);
  assert.deepEqual(
    shown.feed.map((item) => (item.kind === "person" ? item.text : item.kind)),
    [LINK, "run", "site", "Before it closed", "closed", "After it closed"],
  );
});

void test("an unanswered fit card stops waiting and marks itself closed once its posting closed (Next 64)", () => {
  const fitProposed: FeedEvent = { kind: "fit", cv: 1, reasons: ["Matches"], at: at(22) };
  const closed = { ...unread, status: "needsYou" as const, postingClosedAt: at(24) };
  const shown = applicationOf(view([run([fitProposed])], false, closed), WORDS, NOW);
  assert.equal(shown.waiting, undefined);
  const card = shown.feed.find((item) => item.kind === "fit");
  assert.equal(card?.kind === "fit" ? card.closed : undefined, true);
});
