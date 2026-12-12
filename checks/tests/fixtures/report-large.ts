// Reports one failed task whose output is more than a pipe holds, as the runner does at its end,
// then says so on standard output.
import { report } from "../../run-parallel.ts";

report([{ name: "large", code: 1, output: `${"x".repeat(600_000)}END\n`, ms: 0 }]);
process.stdout.write("reported\n");
