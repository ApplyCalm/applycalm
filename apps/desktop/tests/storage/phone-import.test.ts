// A new CV from a file on a phone, with the import the computer keeps (ARCHITECTURE §8): who may go on
// with it, and which AI gets the file. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CV_FILE_BYTES_MAX } from "@applycalm/core/phone-link/cvs";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { zip } from "../../../../packages/resume-engine/src/zip.ts";
import { Refused, THE_PAGE } from "../../src/main/asker.ts";
import { providerStore } from "../../src/main/codex-provider.ts";
import { shownAgent } from "../../src/main/run-agent.ts";
import { BYTES, FILE, finds, LIMIT, working } from "./kept-import.ts";
import { digest, phoneOf, phoneOn } from "./phone-import-setup.ts";

const fixture = (name: string) =>
  new Uint8Array(
    readFileSync(
      new URL(`../../../../packages/resume-engine/tests/fixtures/${name}`, import.meta.url),
    ),
  );
const text = (words: string) => new TextEncoder().encode(words);

void test(
  "a phone's file is read, reviewed whole and saved as the phone left it",
  LIMIT,
  async () => {
    const on = phoneOn();
    assert.deepEqual(await on.now(), { now: { kind: "none" }, saved: null });
    assert.equal(await on.sends(), "here");
    const { import: of, to: agent } = await on.shownTo();
    const file = { name: FILE, digest };
    assert.deepEqual((await on.now()).now, { kind: "file", import: of, file, agent });
    assert.deepEqual([agent.provider, agent.model], ["codex", null]);
    // Nothing goes to an AI before the person presses for it.
    assert.equal(on.kept.status(), null);
    assert.equal(await on.reads(), "done");
    const shown = await on.reviewed();
    assert.notEqual(shown.import, of);
    assert.deepEqual([shown.file, shown.review.whole], [file, { links: [], held: [] }]);
    assert.deepEqual(await on.saved(), { cvs: [], entries: [] });

    const save = on.saveOf(shown, { "cv-0-name": "Help desk", "entry-help-name": "Help centre" });
    const came = await on.phones.save(save, on.rana);
    const { cvs, entries } = await on.saved();
    assert.deepEqual(came, { saved: String(cvs[0]?.id) });
    assert.deepEqual(
      [cvs.length, cvs[0]?.name, entries[0]?.title],
      [1, "Help desk", "Help centre"],
    );
    const after = { import: shown.import, cv: String(cvs[0]?.id) };
    assert.deepEqual(await on.now(), { now: { kind: "none" }, saved: { ...after, here: true } });
    // Another phone hears that it was saved, and by someone else.
    assert.deepEqual((await on.now(phoneOf(2))).saved, { ...after, here: false });
    // The next file leaves the name of the one that was saved.
    await on.sends();
    assert.deepEqual((await on.now()).saved, { ...after, here: true });
    assert.deepEqual(on.faults, []);
  },
);

void test("all a phone hears as its file comes in names that file", LIMIT, async () => {
  const on = phoneOn();
  const told: unknown[] = [];
  on.hears.push(() => void told.push(on.phones.told(1)));
  await on.sends();
  const file = { at: 1, file: FILE, kind: "file" };
  assert.deepEqual(told, [file, file]);
});

/** The bytes of the file from `from` up to `to`, as a phone sends a part. */
const partOf = (from: number, to: number) => ({
  name: FILE,
  size: BYTES.length,
  from,
  bytes: BYTES.slice(from, to),
});

void test(
  "a file in parts is taken once all of it is here, and one that does not follow is not",
  LIMIT,
  async () => {
    const on = phoneOn();
    const half = Math.floor(BYTES.length / 2);
    assert.equal(await on.phones.give(partOf(0, half), on.rana), "more");
    assert.deepEqual((await on.now()).now, { kind: "none" });
    assert.equal(await on.phones.give(partOf(half + 1, BYTES.length), on.rana), "apart");
    assert.equal(await on.phones.give(partOf(0, half), on.rana), "more");
    assert.equal(await on.phones.give(partOf(half, BYTES.length), on.rana), "here");
    assert.equal((await on.now()).now.kind, "file");
    await assert.rejects(on.phones.give(partOf(0, half), THE_PAGE), Refused);
  },
);

void test(
  "a file no CV can be read from is turned away, and leaves no import open",
  LIMIT,
  async () => {
    const on = phoneOn();
    const bomb = zip([
      { name: "word/document.xml", data: Buffer.alloc(CV_FILE_BYTES_MAX + 1, " ") },
    ]);
    const cases = [
      ["notCv", text("Just some notes")],
      ["notCv", Uint8Array.of(0x50, 0x4b, 3, 4, 9)],
      ["unopened", text("%PDF-1.7 and no more")],
      ["pictures", fixture("blank.pdf")],
      ["tooBig", new Uint8Array(bomb)],
    ] as const;
    for (const [why, bytes] of cases) {
      assert.equal(await on.sends(bytes), why);
      assert.deepEqual((await on.now()).now, { kind: "none" }, why);
    }
    // Told from the first part, before the rest is sent.
    const first = { name: FILE, size: CV_FILE_BYTES_MAX + 1, from: 0, bytes: BYTES };
    assert.equal(await on.phones.give(first, on.rana), "tooBig");
    assert.deepEqual(on.kept.list(), []);
  },
);

void test(
  "a CV with more text than an agent gets in one message is taken whole",
  LIMIT,
  async () => {
    const on = phoneOn();
    const words = "Drew train routes. ".repeat(1500);
    const open =
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">';
    const body = `${open}<w:body><w:p><w:r><w:t>${words}</w:t></w:r></w:p></w:body></w:document>`;
    const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>';
    const long = zip([
      { name: "[Content_Types].xml", data: Buffer.from(types) },
      { name: "word/document.xml", data: Buffer.from(body) },
    ]);
    assert.equal(await on.sends(new Uint8Array(long), "rana.docx"), "here");
  },
);

void test(
  "while the computer has an import of its own, a phone adds no file and hears no more of it",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.add("secret.pdf");
    assert.equal(await on.sends(), "busy");
    assert.deepEqual((await on.now()).now, { kind: "other" });
    assert.deepEqual(on.phones.told(3), { at: 3, kind: "other" });
    assert.deepEqual(
      on.kept.list().map(({ name }) => name),
      ["secret.pdf"],
    );
    await on.kept.find();
    assert.deepEqual((await on.now()).now, { kind: "other" });
  },
);

void test(
  "a file added at the computer makes a phone's import the computer's own",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.sends();
    const shown = await on.shownTo();
    await on.add("other.pdf");
    assert.deepEqual((await on.now()).now, { kind: "other" });
    assert.equal(await on.phones.read(shown, on.rana), "changedSince");
    assert.equal(await on.phones.drop({ import: shown.import }, on.rana), "changedSince");
    assert.equal(on.kept.list().length, 2);
  },
);

/** A file that someone adds at the computer, which is being opened until the test lets it in. */
function opensAtComputer(on: ReturnType<typeof phoneOn>, name = "secret.pdf") {
  const held = Promise.withResolvers<void>();
  const adding = on.kept.change(async (files) => {
    await held.promise;
    return files.add([{ name, bytes: BYTES }]);
  });
  return async () => {
    held.resolve();
    await adding;
  };
}

void test(
  "a file the computer still opens goes to no AI by a phone's press, and is the computer's own",
  LIMIT,
  async () => {
    let runs = 0;
    const on = phoneOn(() => {
      runs += 1;
      return finds();
    });
    let allowed = true;
    const lost = { ...on.rana, still: () => allowed };
    await on.sends(BYTES, FILE, lost);
    const shown = await on.shownTo();
    const opened = opensAtComputer(on);
    assert.deepEqual((await on.now()).now, { kind: "other" });
    assert.deepEqual(on.phones.told(4), { at: 4, kind: "other" });
    assert.equal(await on.phones.read(shown, lost), "changedSince");
    assert.equal(await on.phones.drop({ import: shown.import }, lost), "changedSince");
    assert.equal(await on.sends(), "busy");
    allowed = false;
    on.phones.phonesChanged();
    await opened();
    assert.deepEqual(
      on.kept.list().map(({ name }) => name),
      [FILE, "secret.pdf"],
    );
    assert.equal(runs, 0);
  },
);

void test(
  "a run for a phone starts with no file of the computer's that came in before it",
  LIMIT,
  async () => {
    let runs = 0;
    const on = phoneOn(() => {
      runs += 1;
      return finds();
    });
    await on.sends();
    const opened = opensAtComputer(on);
    const finding = on.kept.findSent(shownAgent(on.agentOf()));
    await opened();
    assert.deepEqual(await finding, { kind: "cancelled" });
    assert.deepEqual([runs, on.kept.list().length], [0, 2]);
    // The computer's own press reads both.
    assert.equal((await on.kept.find()).kind, "found");
  },
);

void test(
  "a late press reaches no file that came after the one it is about was removed at the computer",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.sends();
    const first = await on.shownTo();
    const [row] = on.kept.list();
    assert.ok(row !== undefined);
    await on.kept.change((files) => files.remove(row.id));
    assert.deepEqual((await on.now()).now, { kind: "none" });
    await on.sends(fixture("cv.docx"), "rana.docx");
    assert.equal(await on.phones.read(first, on.rana), "changedSince");
    assert.equal(await on.phones.drop({ import: first.import }, on.rana), "changedSince");
    const { now } = await on.now();
    assert.ok(now.kind === "file");
    assert.equal(now.file.name, "rana.docx");
  },
);

void test(
  "a phone removed after a file was added at the computer takes nothing with it",
  LIMIT,
  async () => {
    const on = phoneOn();
    let allowed = true;
    await on.sends(BYTES, FILE, { ...on.rana, still: () => allowed });
    await on.add("other.pdf");
    allowed = false;
    on.phones.phonesChanged();
    assert.deepEqual(
      on.kept.list().map(({ name }) => name),
      [FILE, "other.pdf"],
    );
  },
);

void test("two phones that send a file at once leave one file in the import", LIMIT, async () => {
  const on = phoneOn();
  const answers = await Promise.all([
    on.sends(),
    on.sends(fixture("cv.docx"), "rana.docx", phoneOf(2)),
  ]);
  assert.deepEqual(answers, ["here", "busy"]);
  assert.deepEqual(
    on.kept.list().map(({ name }) => name),
    [FILE],
  );
});

void test("the file goes to the AI the phone named alone", LIMIT, async () => {
  let runs = 0;
  const on = phoneOn(() => {
    runs += 1;
    return finds();
  });
  await on.sends();
  const before = await on.shownTo();
  await on.use((now) => ({ ...now, cliModel: "claude/opus" }));
  assert.equal(await on.phones.read(before, on.rana), "agentChanged");
  const { to } = await on.shownTo();
  assert.deepEqual([runs, to.provider, to.model], [0, "claude", "claude/opus"]);
  assert.equal(await on.reads(), "done");
  await on.reviewed();
  assert.equal(runs, 1);
});

void test(
  "a yes for one Codex account or its AI provider sends the file to no other",
  LIMIT,
  async () => {
    let runs = 0;
    const on = phoneOn(() => {
      runs += 1;
      return finds();
    });
    await on.sends();
    const own = await on.shownTo();
    const WORK = { id: "codex-11111111-3333-4333-8333-333333333333", name: "Work" };
    await on.use((now) => ({ ...now, codexAccounts: [WORK], codexAccount: WORK.id }));
    assert.equal(await on.phones.read(own, on.rana), "agentChanged");
    await on.use((settings) => {
      const { codexAccount: _, ...others } = settings;
      return others;
    });
    // The person says yes at the computer to another provider of the same Codex.
    const provider = { name: "Elsewhere", address: "https://llm.example.com/v1" };
    await providerStore(on.agentOf().providerFile).write(provider);
    assert.equal(await on.phones.read(own, on.rana), "agentChanged");
    assert.equal(runs, 0);
    // A new name for the account changes nobody who gets the text.
    const now = await on.shownTo();
    await on.use((settings) => ({ ...settings, codexAccounts: [{ ...WORK, name: "Day job" }] }));
    assert.deepEqual(await on.shownTo(), now);
    assert.equal(await on.reads(), "done");
    await on.reviewed();
    assert.equal(runs, 1);
  },
);

const fails = () => fakeHarness([], { ended: "failed" });

void test(
  "a run that brought nothing says why, and the file can be read again",
  LIMIT,
  async () => {
    let harness = fails;
    const on = phoneOn(() => harness());
    await on.sends();
    await on.reads();
    const until = async () => {
      for (;;) {
        const { now } = await on.now();
        if (now.kind === "file") return now;
        await new Promise((next) => setImmediate(next));
      }
    };
    assert.deepEqual((await until()).ended, { why: "stopped" });
    harness = finds;
    assert.equal(await on.reads(), "done");
    await on.reviewed();
  },
);

void test(
  "Stop keeps nothing and leaves the file, and a late press changes no other import",
  LIMIT,
  async () => {
    const { harness, atWork } = working();
    const on = phoneOn(harness);
    await on.sends();
    const first = await on.keyNow();
    await on.reads();
    await atWork;
    const reading = await on.keyNow();
    assert.equal(on.phones.told(1)?.kind, "reading");
    // Another file waits until the AI is done with this one.
    assert.equal(await on.sends(), "busy");
    assert.equal(await on.phones.stop({ import: first }, on.rana), "changedSince");
    assert.equal(await on.phones.drop({ import: reading }, on.rana), "changedSince");
    assert.equal(await on.phones.stop({ import: reading }, on.rana), "done");
    const { now } = await on.now();
    assert.deepEqual([now.kind, on.kept.list().length], ["file", 1]);
    assert.equal(await on.phones.drop({ import: reading }, on.rana), "done");
    assert.deepEqual((await on.now()).now, { kind: "none" });
    await on.sends();
    assert.equal(await on.phones.drop({ import: reading }, on.rana), "changedSince");
    assert.equal(on.kept.list().length, 1);
  },
);

void test(
  "a phone removes a review with its file, and another file takes the place of one not read",
  LIMIT,
  async () => {
    const on = phoneOn();
    await on.sends();
    await on.sends(fixture("cv.docx"), "rana.docx");
    assert.deepEqual(
      on.kept.list().map(({ name }) => name),
      ["rana.docx"],
    );
    await on.sends();
    await on.reads();
    const { import: of } = await on.reviewed();
    assert.equal(await on.sends(), "busy");
    assert.equal(await on.phones.drop({ import: of }, on.rana), "done");
    assert.deepEqual(await on.now(), { now: { kind: "none" }, saved: null });
    assert.deepEqual(await on.saved(), { cvs: [], entries: [] });
  },
);

void test("a phone removed as the AI reads ends that, and its file goes", LIMIT, async () => {
  const { harness, atWork } = working();
  const on = phoneOn(harness);
  let allowed = true;
  const lost = { ...on.rana, still: () => allowed };
  await on.sends(BYTES, FILE, lost);
  // Another phone changes nothing of it.
  on.phones.phonesChanged();
  assert.equal(on.kept.list().length, 1);
  await on.reads(lost);
  await atWork;
  allowed = false;
  on.phones.phonesChanged();
  assert.deepEqual((await on.now()).now, { kind: "none" });
  assert.equal(on.kept.status(), null);
});
