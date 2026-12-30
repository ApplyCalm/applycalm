// GitHub asks the owner for a review of a pull request that changes a judge path (ENGINEERING §4.5),
// so each line of judge-paths.txt has one in the code owners file.
import { type Finding, matchesAny } from "./lib.ts";

export const OWNERS = ".github/CODEOWNERS";

const fault = (message: string, fix: string): Finding => ({
  check: "owners",
  file: OWNERS,
  message,
  fix,
});

/**
 * Each judge path that neither its own line of the code owners file nor its folder's covers, and
 * each line with no owner or another one. GitHub follows the last line that fits, so such a line
 * takes the owner away.
 */
export function findOwnerFaults(owners: string, judgePaths: readonly string[]): Finding[] {
  const rules = owners.split("\n").flatMap((line) => {
    const [path = "", ...names] = line
      .replace(/(?:^|\s)#.*/, "")
      .trim()
      .split(/\s+/);
    return path === ""
      ? []
      : [
          {
            line,
            path: path.replace(/^\//, ""),
            owner: names.join(" "),
            isOwned: names.length > 0 && names.every((name) => /^@\w/.test(name)),
          },
        ];
  });
  const owned = rules.filter(({ isOwned }) => isOwned);
  const paths = owned.map(({ path }) => path);
  return [
    ...rules
      .filter(({ isOwned }) => !isOwned)
      .map(({ line }) => fault(`Its line "${line}" names no owner.`, "Name one, or remove it.")),
    ...owned
      .filter(({ owner }) => owner !== owned[0]?.owner)
      .map(({ line }) =>
        fault(
          `Its line "${line}" names another owner than the first line.`,
          "Name the owner the others have.",
        ),
      ),
    ...judgePaths
      .filter((path) => !matchesAny(path, paths))
      .map((path) =>
        fault(
          `It names no owner for "${path}", a judge path.`,
          `Add the line \`/${path} @<the owner>\`, as the others have it.`,
        ),
      ),
  ];
}
