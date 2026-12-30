import { electronTests } from "../../electron-tests.ts";

const [program, ...args] = process.argv.slice(2);
if (program === undefined) throw new Error("Missing Electron path");
process.exit(electronTests(program, args));
