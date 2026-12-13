// Reports two failed tasks, the first with more output than a pipe holds on macOS or Linux and no
// newline at its end, as the runner does at its end, then says so on standard output.
import { report } from "../../run-parallel.ts";

report([
  { name: "alpha", code: 1, output: `${"x".repeat(2_000_000)}ALPHA-END`, ms: 0 },
  { name: "beta", code: 2, output: "beta broke\n", ms: 0 },
]);
process.stdout.write("reported\n");
