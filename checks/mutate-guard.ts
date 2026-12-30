// ENGINEERING §3.2: makes one small change at a time to the guard's code and runs the guard's tests
// on it. A change no test catches is printed, for a person to weigh: it needs a test, or it changes
// nothing the guard answers. Run by hand: bun checks/mutate-guard.ts [file names, such as act.ts
// or languages/shape.ts]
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
import { stripVTControlCharacters } from "node:util";
import { GUARD } from "./guard-coverage.ts";
import { blankComments, blankStrings } from "./lexer.ts";
import { lineOf } from "./lib.ts";
import type { TaskResult } from "./run-parallel.ts";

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

/** Just after the type that starts at `at`: its semicolon, or the brace that ends an interface. */
function typeEnd(code: string, at: number, isInterface: boolean): number {
  let depth = 0;
  for (let i = at; i < code.length; i += 1) {
    const char = code.charAt(i);
    if (/[([{<]/.test(char)) depth += 1;
    if (/[)\]}]/.test(char) || (char === ">" && code[i - 1] !== "=")) depth -= 1;
    if (depth === 0 && (char === ";" || (isInterface && char === "}"))) return i + 1;
  }
  return code.length;
}

/** The code alone: comments, strings, patterns and types are blank, and offsets hold. */
function codeOnly(text: string): string {
  const code = blankStrings(blankComments(text));
  let out = "";
  let from = 0;
  for (const { 1: kind, index } of code.matchAll(/^(?:export )?(type|interface) (?=[^\s{*])/gm)) {
    if (index < from) continue;
    const end = typeEnd(code, index, kind === "interface");
    out += code.slice(from, index) + code.slice(index, end).replaceAll(/[^\n]/g, " ");
    from = end;
  }
  return out + code.slice(from);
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

/** What became of a change: no test failed, one did, or the run itself broke and proves nothing. */
type Outcome = "missed" | "caught" | "broken";

/** What Bun ends with when `--bail` stops it at a failed test, or at an error outside the tests. */
const BAILED = /^Bailed out after \d+ failures?$/m;

interface Run extends Pick<TaskResult, "code" | "output"> {
  /** Whether it was stopped at its limit. */
  readonly late: boolean;
}

/** Judges how a run of the tests ended. Only a run stopped at its limit is an endless loop. */
export function outcomeOf(run: Run): Outcome {
  if (run.code === 0) return "missed";
  const stopped = BAILED.test(stripVTControlCharacters(run.output));
  return run.late || stopped ? "caught" : "broken";
}

/** Runs `tests` of the guard in the copy at `root`, for no longer than `limit` milliseconds. */
export async function runTests(
  root: string,
  tests: readonly string[],
  limit = LIMIT_MS,
): Promise<Outcome> {
  const child = Bun.spawn(["bun", "test", "--bail", ...tests], {
    cwd: root,
    stdout: "ignore",
    stderr: "pipe",
  });
  let late = false;
  const timer = setTimeout(() => {
    // One that has just ended by itself was not stopped here.
    if (child.exitCode !== null || child.signalCode !== null) return;
    late = true;
    child.kill("SIGKILL");
  }, limit);
  const ended = child.exited.finally(() => clearTimeout(timer));
  const [output, code] = await Promise.all([new Response(child.stderr).text(), ended]);
  return outcomeOf({ code, output, late });
}

export function copyGuard(): string {
  const root = mkdtempSync(join(tmpdir(), "applycalm-mutants-"));
  try {
    for (const folder of [dirname(GUARD), dirname(TESTS)])
      cpSync(folder, join(root, folder), { recursive: true });
    const packages = "packages/browser-engine/node_modules";
    symlinkSync(resolve(packages), join(root, packages));
    return root;
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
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

/** What the tests say of what `root` holds, a change of `file`: its own tests run first. */
async function judged(root: string, file: string): Promise<Outcome> {
  const own = ownTests(file);
  const first = own.length === 0 ? "missed" : await runTests(root, own);
  return first === "missed" ? runTests(root, [TESTS]) : first;
}

const said = ({ file, text, mutant }: Job): string => {
  const at = lineOf(text, mutant.offset);
  const line = text.split("\n")[at - 1]?.trim() ?? "";
  return `${file}:${at} ${mutant.from} became ${mutant.to || "nothing"}: ${line}`;
};

/** Takes jobs from `queue` until it is empty, in a copy of its own, and answers those not caught. */
async function work(queue: Job[]): Promise<{ readonly job: Job; readonly outcome: Outcome }[]> {
  const root = copyGuard();
  const left: { job: Job; outcome: Outcome }[] = [];
  try {
    if ((await runTests(root, [TESTS])) !== "missed")
      throw new Error("The guard's tests fail with nothing changed");
    for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
      const path = join(root, job.file);
      writeFileSync(path, mutate(job.text, job.mutant));
      const outcome = await judged(root, job.file);
      if (outcome !== "caught") left.push({ job, outcome });
      writeFileSync(path, job.text);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  return left;
}

/** What all the workers left. When one fails, the others stop too and remove their copies first. */
async function worked(queue: Job[]) {
  const workers = Array.from({ length: WORKERS }, async () => {
    try {
      return await work(queue);
    } catch (error) {
      queue.length = 0;
      throw error;
    }
  });
  await Promise.allSettled(workers);
  return (await Promise.all(workers)).flat();
}

/** Every small change to the guard's files that `asked` names, or to all of them. */
export const jobsOf = (asked: readonly string[]): Job[] =>
  readdirSync(GUARD, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => asked.length === 0 || asked.some((name) => file === join(GUARD, name)))
    .flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return mutantsOf(text).map((mutant): Job => ({ file, text, mutant }));
    });

async function main(): Promise<void> {
  const asked = process.argv.slice(2);
  const queue = jobsOf(asked);
  const total = queue.length;
  if (total === 0) throw new Error(`No code to change in ${asked.join(", ")}`);
  const left = await worked(queue);
  const linesOf = (which: Outcome) =>
    left.flatMap(({ job, outcome }) => (outcome === which ? [said(job)] : [])).toSorted();
  for (const line of linesOf("missed")) console.log(line);
  console.log(`The guard's tests caught ${total - left.length} of ${total} changes.`);
  const broken = linesOf("broken");
  if (broken.length === 0) return;
  console.error(`The tests did not run to their end on ${broken.length} changes:`);
  for (const line of broken) console.error(line);
  process.exitCode = 1;
}

if (import.meta.main) await main();
