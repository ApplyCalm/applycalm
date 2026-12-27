// The mark of work in the pane of a list. The drawing turns in its icon, whose own box would grow
// and stand off the line.
import { Icon } from "@applycalm/ui";
import { LoaderCircle } from "lucide-react";

export const Turning = () => (
  <Icon
    icon={LoaderCircle}
    className="text-link *:origin-center *:animate-spin motion-reduce:*:animate-none"
  />
);
