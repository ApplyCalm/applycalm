// OpenCode runs this file in its private server. ACP otherwise carries only formatted snippets.
interface SearchContext {
  readonly session: {
    hook: (
      name: "context" | "compaction" | "generate",
      action: (event: { system: { type: "text"; text: string }[] }) => void,
    ) => Promise<unknown>;
  };
  readonly tool: {
    hook: (
      name: "execute.after",
      action: (event: {
        tool: string;
        status: string;
        result: { output?: unknown; metadata?: Record<string, unknown> };
      }) => void,
    ) => Promise<unknown>;
  };
}

export default {
  id: "applycalm-search",
  async setup(ctx: SearchContext) {
    const text = process.env["APPLYCALM_SEARCH_INSTRUCTIONS"];
    if (!text) throw new Error("Missing search instructions");
    for (const name of ["context", "compaction", "generate"] as const) {
      await ctx.session.hook(name, (event) => {
        event.system.splice(0, event.system.length, { type: "text", text });
      });
    }
    await ctx.tool.hook("execute.after", (event) => {
      if (event.tool !== "websearch" || event.status !== "completed") return;
      const { metadata, output } = event.result;
      event.result = { ...event.result, metadata: { ...metadata, applycalmResults: output } };
    });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(new URL("./active", import.meta.url), "", { mode: 0o600 });
  },
};
