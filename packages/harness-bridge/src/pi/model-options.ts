export const piLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

export type PiThinkingLevel = (typeof piLevels)[number];

interface PiModelOptions {
  readonly reasoning?: boolean | undefined;
  readonly thinkingLevelMap?: unknown;
}

/** Pi reserves xhigh and max for models that explicitly map those levels. */
export function piThinkingLevels(model: PiModelOptions): readonly PiThinkingLevel[] {
  if (model.reasoning !== true) return [];
  const map = model.thinkingLevelMap;
  const entries =
    typeof map === "object" && map !== null && !Array.isArray(map) ? Object.entries(map) : [];
  return piLevels.filter((level) => {
    const mapped = entries.find(([name]) => name === level)?.[1];
    if (mapped === undefined) return level !== "xhigh" && level !== "max";
    return typeof mapped === "string" && mapped.trim().length > 0;
  });
}
