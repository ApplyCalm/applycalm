// What the app remembers of each application that had the browser's tab, until the person deletes
// it: that it had the tab, and the hosts its pages named and led to (ARCHITECTURE §4.4, Next 42).
import type { PageReader } from "@applycalm/browser-engine/snapshot";

/** A reader, with the application it reads for. */
interface ReadFor {
  readonly application: number;
  readonly reader: Pick<PageReader, "namedHosts" | "ledHosts">;
}

/** Hosts of each application, kept once the reader that found them is gone. */
function hostsKept() {
  const byApp = new Map<number, ReadonlySet<string>>();
  const of = (application: number): readonly string[] => [...(byApp.get(application) ?? [])];
  return {
    of,
    keep: (application: number, hosts: readonly string[]) => {
      byApp.set(application, new Set([...of(application), ...hosts]));
    },
    drop: (application: number) => void byApp.delete(application),
  };
}

export type TabMemory = ReturnType<typeof tabMemory>;

export function tabMemory() {
  const [named, led] = [hostsKept(), hostsKept()];
  const had = new Set<number>();
  // A reader may close after the delete. No later application gets the same number.
  const deleted = new Set<number>();
  return {
    /** Every application that had the tab. */
    had: (): ReadonlySet<number> => had,
    uses: (application: number) => {
      if (!deleted.has(application)) had.add(application);
    },
    /** The hosts found by an application's links, and by the pages that led to them. */
    named: named.of,
    led: led.of,
    keep: ({ application, reader }: ReadFor) => {
      if (deleted.has(application)) return;
      named.keep(application, reader.namedHosts());
      led.keep(application, reader.ledHosts());
    },
    /** Forgets `application`, which the person deleted, for good. */
    drop: (application: number) => {
      deleted.add(application);
      had.delete(application);
      named.drop(application);
      led.drop(application);
    },
  };
}
