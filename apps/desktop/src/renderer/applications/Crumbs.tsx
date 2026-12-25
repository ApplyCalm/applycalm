import type { Relatives } from "../workspace/fork-item.ts";
import { ForkCrumb } from "./ForkCrumb.tsx";
import { ApplicationCrumb } from "./SearchCrumb.tsx";

interface CrumbsProps extends Relatives {
  readonly id: string;
  /** The job search the page names already. */
  readonly named?: string | undefined;
}

/** Where application `id` belongs, over its title: its job search, and the one it is a fork of. */
export function Crumbs({ id, named, forks }: CrumbsProps) {
  return (
    <div className="flex flex-wrap gap-x-3">
      <ApplicationCrumb application={id} named={named} />
      {forks === undefined ? null : <ForkCrumb id={id} forks={forks} />}
    </div>
  );
}
