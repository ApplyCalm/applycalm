// Where electron-builder puts a plain app folder, for the build and the tests that start it.

/** Where the resources of a plain app folder are in its output, as electron-builder names them. */
export function unpackedResources({
  platform,
  arch,
}: Pick<NodeJS.Process, "platform" | "arch">): readonly string[] {
  if (platform === "darwin")
    return [arch === "arm64" ? "mac-arm64" : "mac", "ApplyCalm.app", "Contents", "Resources"];
  const system = platform === "win32" ? "win" : "linux";
  return [`${system}${arch === "arm64" ? "-arm64" : ""}-unpacked`, "resources"];
}
