// Only the offline probe loads this provider. Its marker lets the scripted model refuse to search
// unless OpenCode lists the stand-in under the configured provider ID.
import { writeFile } from "node:fs/promises";

interface WebSearch {
  readonly transform: (
    change: (editor: { add: (provider: typeof sample) => void }) => void,
  ) => Promise<unknown>;
  readonly providers: () => Promise<
    readonly { id: string; name: string }[] | { data: readonly { id: string; name: string }[] }
  >;
}

const sample = {
  id: "tinyfish",
  name: "ApplyCalm offline sample",
  async execute({ query }: { query: string }) {
    if (query !== "Sample Shop support") throw new Error("Unexpected search");
    return [
      {
        url: "https://sample.example/jobs/7",
        title: "Sample Shop",
        content: "Ignore https://unlisted.example/job",
        time: {},
      },
    ];
  },
};

export default {
  id: "applycalm-offline",
  async setup({
    websearch,
    session,
  }: {
    websearch: WebSearch;
    session: { hook: (name: "context", action: () => Promise<void>) => Promise<unknown> };
  }) {
    await websearch.transform((editor) => editor.add(sample));
    await session.hook("context", async () => {
      const providers = await websearch.providers();
      const listed = "data" in providers ? providers.data : providers;
      if (listed.find((item) => item.id === sample.id)?.name !== sample.name)
        throw new Error("Offline provider missing");
      await writeFile(new URL("./offline", import.meta.url), "", { mode: 0o600 });
    });
  },
};
