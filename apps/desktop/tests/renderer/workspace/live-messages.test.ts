// Where the feed shows each message: before the run that read it, where a run at work read it, or
// at the end with its mark until a run takes it (docs/T3_FEATURES.md §3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { joinsOf } from "../../../src/renderer/workspace/feed-parts.ts";
import type { JobView } from "../../../src/shared/job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

type Message = JobView["messages"][number];
const wrote = (text: string, second: number, more: Partial<Message> = {}): Message => ({
  text,
  sentAt: at(second),
  pictures: [],
  ...more,
});
/** The feed's runs and messages in order, a queued message with a mark before it. */
const feedOf = (runs: JobView["runs"], messages: readonly Message[]) =>
  applicationOf({ ...view(runs), messages: [...messages] }, WORDS, NOW).feed;
const orderOf = (runs: JobView["runs"], messages: readonly Message[]) =>
  // The feed opens with the job link the person pasted.
  feedOf(runs, messages)
    .slice(1)
    .flatMap((item) => {
      if (item.kind === "run") return ["run"];
      if (item.kind !== "person") return [];
      return [item.queued === undefined ? item.text : `queued ${item.text}`];
    });
const later = (id: number, second: number) => ({
  ...run([], "working", id),
  startedAt: at(second),
});

void test("a queued message stands at the feed's end with what names it", () => {
  const messages = [wrote("Shorter, please.", 5, { queued: 3 })];
  assert.deepEqual(orderOf([run([], "working")], messages), ["run", "queued Shorter, please."]);
  const last = feedOf([run([], "working")], messages).at(-1);
  assert.deepEqual(last?.kind === "person" ? last.queued : undefined, {
    message: 3,
    sentAt: at(5),
  });
});

void test("a message stands before the run that read it, though it was sent during the one before", () => {
  const messages = [
    wrote("Shorter, please.", 5, { run: 2 }),
    wrote("And in Lisbon.", 45, { queued: 4 }),
  ];
  assert.deepEqual(orderOf([run([]), later(2, 42)], messages), [
    "run",
    "Shorter, please.",
    "run",
    "queued And in Lisbon.",
  ]);
});

void test("a queued message on its way into the run at work says so, and the others do not", () => {
  const messages = [wrote("One.", 5, { queued: 3 }), wrote("Two.", 6, { queued: 4 })];
  const job = { ...view([run([], "working")]), messages, steering: [4] };
  const queued = applicationOf(job, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "person" && item.queued ? [item.queued.steering] : [],
  );
  assert.deepEqual(queued, [undefined, true]);
});

void test("a message the run at work read stands where the run read it, with its mark, and joins none", () => {
  const messages = [
    wrote("One.", 5, { run: 1, steered: { at: at(9), words: 0, nth: 1 } }),
    wrote("Two.", 6, { run: 1, steered: { at: at(9), words: 0, nth: 2 } }),
  ];
  const feed = feedOf([run([], "working")], messages);
  const steered = feed.flatMap((item) => (item.kind === "person" ? [item.steered] : []));
  assert.deepEqual(steered.slice(-2), [true, true]);
  assert.equal(joinsOf(feed).size, 0);
});

void test("a queued message joins no message around it", () => {
  const messages = [wrote("One.", 5, { queued: 3 }), wrote("Two.", 6, { queued: 4 })];
  const feed = feedOf([run([], "working")], messages);
  assert.equal(joinsOf(feed).size, 0);
});

const clear = (id: number, second: number, last: number, words = 0) => ({
  id,
  at: at(second),
  run: last,
  words,
});

void test("a clear stands between the message read before it and what came after, with the queued last", () => {
  const messages = [
    wrote("Shorter, please.", 5, { run: 1, clear: 1 }),
    wrote("And in Lisbon.", 45, { run: 2, clear: 2 }),
    wrote("One more thing.", 50, { queued: 4 }),
  ];
  const clears = [clear(1, 44, 1), clear(2, 48, 2)];
  const job = { ...view([run([]), later(2, 46)]), messages, clears };
  const { feed } = applicationOf(job, WORDS, NOW);
  assert.deepEqual(
    feed.slice(1).map((item) => (item.kind === "person" ? item.text : item.kind)),
    ["Shorter, please.", "run", "cleared", "And in Lisbon.", "run", "cleared", "One more thing."],
  );
  assert.deepEqual(
    feed.flatMap((item) => (item.kind === "cleared" ? [item.at.toISOString()] : [])),
    [at(44), at(48)],
  );
});

/** The words and lines of the feed in order. */
const wordsOf = (job: JobView) =>
  applicationOf(job, WORDS, NOW)
    .feed.slice(1)
    .flatMap((item) => {
      if (item.kind === "person") return [item.text];
      if (item.kind === "agent") return [item.text.en];
      return item.kind === "cleared" ? ["line"] : [];
    });
const says = (text: string, second: number) => ({ kind: "agent", text, at: at(second) }) as const;

void test("a clear made after the clock went back stands under all it took", () => {
  const messages = [
    wrote("Shorter, please.", 20, { run: 1, clear: 1 }),
    wrote("And in Lisbon.", 6, { run: 2 }),
  ];
  const first = {
    ...run([says("I led with it.", 50), says("Shorter now.", 5)]),
    startedAt: at(30),
  };
  const second = { ...later(2, 7), events: [says("Done.", 8)] };
  const job = { ...view([first, second]), messages, clears: [clear(1, 4, 1, 1)] };
  assert.deepEqual(wordsOf(job), [
    "Shorter, please.",
    "I led with it.",
    "line",
    "Shorter now.",
    "And in Lisbon.",
    "Done.",
  ]);
});

void test("what comes after the clear stands under its line though the clock went back since", () => {
  const messages = [
    wrote("Shorter, please.", 5, { run: 1, clear: 1 }),
    wrote("And in Lisbon.", 6, { run: 2 }),
  ];
  const second = { ...later(2, 7), events: [says("Done.", 8)] };
  const job = { ...view([run([says("Yes.", 9)]), second]), messages };
  assert.deepEqual(wordsOf({ ...job, clears: [clear(1, 55, 1, 1)] }), [
    "Shorter, please.",
    "Yes.",
    "line",
    "And in Lisbon.",
    "Done.",
  ]);
});

void test("two clears in one run each stand after the words said by then", () => {
  const events = [says("One.", 10), says("Two.", 20), says("Three.", 30)];
  const job = { ...view([run(events)]), clears: [clear(1, 15, 1, 1), clear(2, 12, 1, 2)] };
  assert.deepEqual(wordsOf(job), ["One.", "line", "Two.", "line", "Three."]);
});

/** Whether each clear's line asks for the search's words. */
const wants = (job: JobView) =>
  applicationOf(job, WORDS, NOW).feed.flatMap((item) =>
    item.kind === "cleared" ? [item.wantsWords === true] : [],
  );

void test("the last line says a search has no words left, until the person writes or a turn works", () => {
  const cleared = (text: string, id: number) => wrote(text, 0, { clear: id });
  const messages = [cleared("Kestrel Maps", 1), cleared("Birch Mill", 2)];
  const clears = [clear(1, 44, 1), clear(2, 48, 1)];
  const base = view([run([])]);
  const application = { ...base.application, sourceUrl: null };
  const job: JobView = { ...base, application, messages, clears };
  assert.deepEqual(wants(job), [false, true]);
  assert.deepEqual(wants({ ...job, working: true }), [false, false]);
  const more = [...messages, wrote("Alder Shop", 50, { queued: 5 })];
  assert.deepEqual(wants({ ...job, messages: more }), [false, false]);
  // No search is told what another agent wrote, so the person still has to write.
  const theirs = [...messages, wrote("Alder Shop", 50, { queued: 5, by: 4 })];
  assert.deepEqual(wants({ ...job, messages: theirs }), [false, true]);
  // One queued before the clear waits for the turn that reads the posting, so no search is told it.
  const before = [...messages, wrote("Keep it short.", 47, { queued: 5 })];
  assert.deepEqual(wants({ ...job, messages: before }), [false, true]);
  // An application with its link searches for nothing, and one agent needs a link in any case.
  assert.deepEqual(wants({ ...job, application: base.application }), [false, false]);
  assert.deepEqual(wants({ ...job, agent: { ...base.agent, pi: true } }), [false, false]);
});

/** A line of "Edit from here" made on the message run `from` read. */
const rewind = (id: number, second: number, last: number, from: number) => ({
  ...clear(id, second, last),
  from: { run: from, words: 0 },
});
/** Each message of the feed with the line that set it aside, and each line with its number. */
const asides = (job: JobView) =>
  applicationOf(job, WORDS, NOW).feed.flatMap((item) => {
    if (item.kind === "person" && item.aside !== undefined) return [`${item.text} ${item.aside}`];
    if (item.kind === "person") return [item.text];
    return item.kind === "cleared" ? [`line ${item.rewind ?? "clear"}`] : [];
  });

void test("an edit from a message leaves what stands before it, and its line ends what it set aside", () => {
  const messages = [
    wrote("Lead with maps.", 1, { run: 1, editFrom: 1 }),
    wrote("In May.", 5, { run: 2, clear: 1 }),
    wrote("In June.", 50, { run: 3, editFrom: 3 }),
  ];
  const runs = [run([]), later(2, 10), later(3, 52)];
  const job = { ...view(runs), messages, clears: [rewind(1, 45, 2, 2)] };
  const { feed } = applicationOf(job, WORDS, NOW);
  assert.deepEqual(asides(job).slice(1), ["Lead with maps.", "In May. 1", "line 1", "In June."]);
  assert.deepEqual(
    feed.flatMap((item) => (item.kind === "person" && item.editFrom ? [item.editFrom] : [])),
    [
      { message: 1, sentAt: at(1) },
      { message: 3, sentAt: at(50) },
    ],
  );
});

void test("an edit from further back sets aside an older edit's line with what stands around it", () => {
  const messages = [
    wrote("Lead with maps.", 1, { run: 1, clear: 2 }),
    wrote("In May.", 5, { run: 2, clear: 1 }),
    wrote("In June.", 46, { run: 3, clear: 2 }),
    wrote("Not read yet.", 54, { clear: 2 }),
  ];
  const runs = [run([]), later(2, 10), later(3, 48)];
  const clears = [rewind(1, 45, 2, 2), rewind(2, 55, 3, 1)];
  assert.deepEqual(asides({ ...view(runs), messages, clears }).slice(1), [
    "Lead with maps. 2",
    "In May. 1",
    "line 1",
    "In June. 2",
    "Not read yet. 2",
    "line 2",
  ]);
});

/** The words, runs and lines of the feed in order, with the number of the edit that set each aside. */
const marksOf = (job: JobView) =>
  applicationOf(job, WORDS, NOW).feed.flatMap((item) => {
    if (item.kind === "cleared") return [`line ${item.rewind ?? "clear"}`];
    if (item.kind !== "person" && item.kind !== "agent" && item.kind !== "run") return [];
    const words = item.kind === "run" ? "run" : item.kind === "agent" ? item.text.en : item.text;
    return [item.aside === undefined ? words : `${words} ${item.aside}`];
  });

void test("a queued message an edit set aside stands right over its line, and no reply above is marked", () => {
  // The person queued two messages, and sent the second into the turn first.
  const messages = [
    wrote("In Lisbon.", 11, { clear: 1 }),
    wrote("In May.", 12, { run: 2, steered: { at: at(20), words: 1, nth: 1 }, clear: 1 }),
  ];
  const second = { ...later(2, 10), events: [says("Before.", 15), says("After.", 25)] };
  const runs = [run([says("One.", 5)]), second];
  const clears = [{ ...clear(1, 45, 2, 2), from: { run: 2, words: 1 } }];
  const marks = [
    "run",
    "One.",
    "run",
    "Before.",
    "In May. 1",
    "After. 1",
    "In Lisbon. 1",
    "line 1",
  ];
  assert.deepEqual(marksOf({ ...view(runs), messages, clears }).slice(1), marks);
  // The clock went back before the person did.
  const early = [{ ...clears[0], ...clear(1, 1, 2, 2), from: { run: 2, words: 1 } }];
  assert.deepEqual(marksOf({ ...view(runs), messages, clears: early }).slice(1), marks);
});

/** The feed of a turn that says "One." and "Two.", with an edit from `from` words on, if any. */
const crossing = (messages: readonly Message[], from?: number) => {
  const runs = [{ ...run([says("One.", 13), says("Two.", 16)]), startedAt: at(10) }];
  const clears =
    from === undefined ? [] : [{ ...clear(1, 45, 1, 2), from: { run: 1, words: from } }];
  return marksOf({ ...view(runs), messages: [...messages], clears }).slice(1);
};

void test("messages sent into a turn stand by the agent's words, as the store sets them aside", () => {
  // The agent showed first that it had read the message it got last.
  const lisbon = { run: 1, steered: { at: at(15), words: 1, nth: 2 } };
  const short = { run: 1, steered: { at: at(19), words: 2, nth: 1 } };
  assert.deepEqual(crossing([wrote("In Lisbon.", 11, lisbon), wrote("Shorter.", 12, short)]), [
    "run",
    "One.",
    "In Lisbon.",
    "Two.",
    "Shorter.",
  ]);
  const last = [wrote("In Lisbon.", 11, lisbon), wrote("Shorter.", 12, { ...short, clear: 1 })];
  assert.deepEqual(crossing(last, 2), [
    "run",
    "One.",
    "In Lisbon.",
    "Two.",
    "Shorter. 1",
    "line 1",
  ]);
  const both = [
    wrote("In Lisbon.", 11, { ...lisbon, clear: 1 }),
    wrote("Shorter.", 12, { ...short, clear: 1 }),
  ];
  assert.deepEqual(crossing(both, 1), [
    "run",
    "One.",
    "In Lisbon. 1",
    "Two. 1",
    "Shorter. 1",
    "line 1",
  ]);
});

void test("two messages between the same words stand in the turn's order, whatever the clock said", () => {
  const short = { run: 1, steered: { at: at(19), words: 1, nth: 1 } };
  const lisbon = { run: 1, steered: { at: at(5), words: 1, nth: 2 } };
  const sent = [wrote("In Lisbon.", 11, lisbon), wrote("Shorter.", 12, short)];
  assert.deepEqual(crossing(sent), ["run", "One.", "Shorter.", "In Lisbon.", "Two."]);
  const last = [wrote("In Lisbon.", 11, { ...lisbon, clear: 1 }), wrote("Shorter.", 12, short)];
  assert.equal(crossing(last, 1).indexOf("Shorter."), 2);
});

void test("messages stand with the run that read them though the clock went back between two runs", () => {
  const messages = [wrote("Lead with maps.", 1, { run: 1 }), wrote("In May.", 4, { run: 2 })];
  const runs = [
    { ...run([says("One.", 20)]), startedAt: at(10) },
    { ...later(2, 5), events: [says("Two.", 6)] },
  ];
  assert.deepEqual(marksOf({ ...view(runs), messages }).slice(1), [
    "Lead with maps.",
    "run",
    "One.",
    "In May.",
    "run",
    "Two.",
  ]);
});

void test("an edit marks the runs its message began and what they said, as the store leaves them out", () => {
  const messages = [
    wrote("Lead with maps.", 1, { run: 1, editFrom: 1 }),
    wrote("In May.", 6, { run: 2, clear: 1 }),
  ];
  const second = { ...later(2, 10), events: [says("Two.", 15)] };
  const third = { ...later(3, 20), events: [says("Three.", 25)] };
  const fourth = { ...later(4, 47), events: [says("Four.", 48)] };
  const runs = [run([says("One.", 5)]), second, third, fourth];
  const clears = [{ ...clear(1, 45, 3, 1), from: { run: 2, words: 0 } }];
  assert.deepEqual(marksOf({ ...view(runs), messages, clears }).slice(1), [
    "Lead with maps.",
    "run",
    "One.",
    "In May. 1",
    "run 1",
    "Two. 1",
    "run 1",
    "Three. 1",
    "line 1",
    "run",
    "Four.",
  ]);
});

void test("the words a search started with can be edited from, and their line asks for new ones", () => {
  const base = view([run([])]);
  const application = { ...base.application, sourceUrl: null };
  const words = wrote("Kestrel Maps", 0, { run: 1, editFrom: 1 });
  const job: JobView = { ...base, application, messages: [words] };
  const [first] = applicationOf(job, WORDS, NOW).feed;
  assert.deepEqual(first?.kind === "person" && first.editFrom, { message: 1, sentAt: at(0) });
  const set = wrote("Kestrel Maps", 0, { run: 1, clear: 1 });
  const edited: JobView = { ...job, messages: [set], clears: [rewind(1, 44, 1, 1)] };
  assert.deepEqual(asides(edited), ["Kestrel Maps 1", "line 1"]);
  assert.deepEqual(wants(edited), [true]);
  // Words from before the message the person edits from still name a job.
  const kept = [words, wrote("In Lisbon.", 5, { run: 1, clear: 1 })];
  assert.deepEqual(wants({ ...edited, messages: kept }), [false]);
});

void test("a message about a field of the page stands in the feed with that field", () => {
  const page = "https://jobs.example.com/apply";
  const fields = [{ question: "City", kind: "textbox" as const, nth: 1, of: 1, page }];
  const last = feedOf([run([])], [wrote("Should say Berlin.", 5, { queued: 3, fields })]).at(-1);
  assert.deepEqual(last?.kind === "person" ? last.fields : undefined, fields);
});

void test("a message keeps what it mentions in the feed", () => {
  const mentions = [{ kind: "entry" as const, id: 2, title: "Map renderer", org: "Lumen Atlas" }];
  const last = feedOf([run([])], [wrote("Say it as there.", 5, { queued: 3, mentions })]).at(-1);
  assert.deepEqual(last?.kind === "person" ? last.mentions : undefined, mentions);
});

void test("a message another agent wrote says whose it is, and joins none of the person's", () => {
  const writer = { id: 4, company: "Harbor Grid", role: "Designer" };
  const messages = [
    wrote("Shorter, please.", 5, { run: 2 }),
    wrote("The notice period is two months.", 6, { run: 2, by: 4, writer }),
    wrote("It was one.", 7, { run: 2, by: 0 }),
  ];
  const feed = feedOf([run([]), later(2, 42)], messages);
  const whose = feed.flatMap((item) => (item.kind === "person" ? [item.agentOf] : []));
  assert.deepEqual(whose.slice(-3), [undefined, writer, "deleted"]);
  assert.equal(joinsOf(feed.slice(-4, -1)).size, 0);
});

void test("the person edits from their own message, and from none another agent wrote", () => {
  const messages = [
    wrote("Shorter, please.", 5, { run: 1, editFrom: 1 }),
    wrote("The notice period is two months.", 6, { run: 1, editFrom: 2, by: 4 }),
  ];
  const { feed } = applicationOf({ ...view([run([])]), messages }, WORDS, NOW);
  const from = feed.flatMap((item) => (item.kind === "person" && item.editFrom ? [item.text] : []));
  assert.deepEqual(from, ["Shorter, please."]);
});
