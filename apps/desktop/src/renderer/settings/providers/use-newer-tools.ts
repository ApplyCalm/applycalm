// The newer versions that are out of the tools the page shows, each asked for on its own.
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import type { ToolKey } from "../../../shared/providers.ts";
import type { NewerAnswer, ShownTool } from "../../../shared/tool-calls.ts";

interface PagedTool extends ShownTool {
  /** Its program, as another one of the same version can have another installer. */
  readonly path: string | null;
}

const nameOf = ({ tool, version, path }: PagedTool) => `${tool} ${version} ${path ?? ""}`;

/**
 * Asks for each of the `tools` while `on`, and again with each new `round`. An answer is of one
 * version of one program, so an updated tool loses its row at once. The app asks a registry once an hour at most.
 */
export function useNewerTools(
  tools: readonly PagedTool[],
  on: boolean,
  round: number | undefined,
): ReadonlyMap<ToolKey, NewerAnswer> {
  const [answers, keep] = useState<ReadonlyMap<string, NewerAnswer | null>>(new Map());
  const wanted = on ? tools.filter(({ version }) => version !== "") : [];
  const names = wanted.map(nameOf).join("\n");
  const request = useMemo(() => ({ names, round }), [names, round]);
  const askAll = useEffectEvent((kept: (one: PagedTool, newer: NewerAnswer | null) => void) => {
    for (const one of wanted)
      void window.applycalm.newerTool({ tool: one.tool, version: one.version }).then(
        (newer) => kept(one, newer),
        // Its setup was removed meanwhile, and its row goes too.
        () => kept(one, null),
      );
  });
  useEffect(() => {
    if (request.names === "") return undefined;
    let current = true;
    askAll((one, newer) => {
      if (current) keep((before) => new Map(before).set(nameOf(one), newer));
    });
    return () => {
      current = false;
    };
  }, [request]);
  return new Map(
    wanted.flatMap((one) => {
      const newer = answers.get(nameOf(one));
      return newer ? [[one.tool, newer] as const] : [];
    }),
  );
}
