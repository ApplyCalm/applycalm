// Static child-process fixture for checks/tests/run-parallel.test.ts.
const [out = "", err = "", code = "0"] = process.argv.slice(2);
if (out !== "") process.stdout.write(`${out}\n`);
if (err !== "") process.stderr.write(`${err}\n`);
process.exit(Number(code));
