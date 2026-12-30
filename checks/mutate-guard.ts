// ENGINEERING §3.2: makes one small change at a time to the guard's code and runs the guard's tests
// on it. A change no test catches is printed, for a person to weigh: it needs a test, or it changes
// nothing the guard answers. Run by hand: bun checks/mutate-guard.ts [file name, such as act.ts]
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { GUARD } from "./guard-coverage.ts";
import { blankComments } from "./lexer.ts";
import { lineOf } from "./lib.ts";

const WORKERS = 4;
/** The tests take about 3 s. A change that makes a loop endless is caught by this limit. */
const LIMIT_MS = 60_000;

const SWAPS: readonly (readonly [RegExp, (found: string) => string])[] = [
  [/===/g, () => "!=="],
  [/!==/g, () => "==="],
  [/&&/g, () => "||"],
  [/\|\|/g, () => "&&"],
  [/(?<=\s)>(?=\s)/g, () => ">="],
  [/(?<=\s)<(?=\s)/g, () => "<="],
  [/(?<=\s)>=(?=\s)/g, () => ">"],
  [/(?<=\s)<=(?=\s)/g, () => "<"],
  [/!(?=[\w(])/g, () => ""],
  [/\btrue\b/g, () => "false"],
  [/\bfalse\b/g, () => "true"],
  [/\.some\(/g, () => ".every("],
  [/\.every\(/g, () => ".some("],
  [/(?<![\w.])\d+(?![\w.])/g, (found) => String(Number(found) + 1)],
];

export interface Mutant {
  readonly offset: number;
  readonly from: string;
  readonly to: string;
}

const blank = (text: string): string => text.replaceAll(/[^\n]/g, " ");

/** The code alone: comments, strings, patterns and types' lines are blank, and offsets hold. */
function codeOnly(text: string): string {
  return blankComments(text)
    .replaceAll(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, blank)
    .replaceAll(/(?<=[(,=:[&|?!]\s*)\/(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/g, blank)
    .replaceAll(/^(?:export )?(?:type|interface) [\s\S]*?(?:;\n|^\}\n)/gm, blank);
}

/** Every single small change to `text`, in the order of the file. */
export function mutantsOf(text: string): Mutant[] {
  const code = codeOnly(text);
  return SWAPS.flatMap(([pattern, swap]) =>
    [...code.matchAll(pattern)].map((match) => ({
      offset: match.index,
      from: match[0],
      to: swap(match[0]),
    })),
  ).toSorted((a, b) => a.offset - b.offset);
}

export const mutate = (text: string, { offset, from, to }: Mutant): string =>
  text.slice(0, offset) + to + text.slice(offset + from.length);

export const TESTS = "packages/browser-engine/tests/guard";

/** Whether `tests` of the guard pass in the copy at `root`. */
async function passes(root: string, tests: readonly string[]): Promise<boolean> {
  const child = Bun.spawn(["bun", "test", "--bail", ...tests], {
    cwd: root,
    stdout: "ignore",
    stderr: "ignore",
    timeout: LIMIT_MS,
    killSignal: "SIGKILL",
  });
  return (await child.exited) === 0;
}

export function copyGuard(): string {
  const root = mkdtempSync(join(tmpdir(), "applycalm-mutants-"));
  for (const folder of [dirname(GUARD), dirname(TESTS)])
    cpSync(folder, join(root, folder), { recursive: true });
  const packages = "packages/browser-engine/node_modules";
  symlinkSync(resolve(packages), join(root, packages));
  return root;
}

interface Job {
  readonly file: string;
  readonly text: string;
  readonly mutant: Mutant;
}

/** The tests named after `file`, such as act-lists.test.ts for act.ts, catch most of its changes. */
function ownTests(file: string): string[] {
  const stem = basename(file, ".ts");
  return readdirSync(TESTS)
    .filter((name) => name.startsWith(stem) && name.endsWith(".test.ts"))
    .map((name) => join(TESTS, name));
}

/** Whether every test passes on what `root` holds, a change of `file`: its own tests run first. */
async function survives(root: string, file: string): Promise<boolean> {
  const own = ownTests(file);
  return (own.length === 0 || (await passes(root, own))) && passes(root, [TESTS]);
}

const said = ({ file, text, mutant }: Job): string => {
  const at = lineOf(text, mutant.offset);
  const line = text.split("\n")[at - 1]?.trim() ?? "";
  return `${file}:${at} ${mutant.from} became ${mutant.to || "nothing"}: ${line}`;
};

/** Takes jobs from `queue` until it is empty, in a copy of its own, and answers the survivors. */
async function work(queue: Job[]): Promise<Job[]> {
  const root = copyGuard();
  const survivors: Job[] = [];
  try {
    if (!(await passes(root, [TESTS])))
      throw new Error("The guard's tests fail with nothing changed");
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      const path = join(root, job.file);
      writeFileSync(path, mutate(job.text, job.mutant));
      if (await survives(root, job.file)) survivors.push(job);
      writeFileSync(path, job.text);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  return survivors;
}

async function main(): Promise<void> {
  const asked = process.argv.slice(2);
  const queue = readdirSync(GUARD)
    .filter((name) => asked.length === 0 || asked.includes(name))
    .flatMap((name) => {
      const text = readFileSync(join(GUARD, name), "utf8");
      return mutantsOf(text).map((mutant): Job => ({ file: join(GUARD, name), text, mutant }));
    });
  const total = queue.length;
  if (total === 0) throw new Error(`No code to change in ${asked.join(", ")}`);
  const survivors = (await Promise.all(Array.from({ length: WORKERS }, () => work(queue)))).flat();
  for (const line of survivors.map(said).toSorted()) console.log(line);
  console.log(`The guard's tests caught ${total - survivors.length} of ${total} changes.`);
}

if (import.meta.main) await main();
